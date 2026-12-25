/* http.c, HTTP protocol client implementation */

#include "eb.h"
#include <poll.h>
#include <signal.h>
#include <time.h>

bool curlActive, netrc;
const char *curlCiphers;
char curlIPV;
int redirect_count = 0;
char *serverData;
long long serverDataLen;
CURL *global_http_handle;
CURLSH *global_share_handle;
CURLM *global_multi_handle;
bool pluginsOn = true;
bool down_bg;			// download in background
bool down_jsbg = true;		// download js in background
char showProgress = 'd';	// dots
static char *httpLanguage;	/* outgoing */

struct BG_JOB {
	struct BG_JOB *next, *prev;
	int state;
	size_t fsize;		// file size
	int file2;		// offset into filename
	char file[4];
};
static struct listHead down_jobs = {
	&down_jobs, &down_jobs
};

void eb_curl_global_init(void)
{
    int i;
    curlActive = true;
    if (curl_global_init(CURL_GLOBAL_ALL)) goto libcurl_init_fail;

// Initialize the global handle, to manage the cookie space.
    global_share_handle = curl_share_init();
    if (global_share_handle == NULL) goto libcurl_init_fail;
    global_multi_handle = curl_multi_init();
    if (global_multi_handle == NULL) goto libcurl_init_fail;

    for (i = CURL_LOCK_DATA_COOKIE; i < CURL_LOCK_DATA_LAST; ++i) curl_share_setopt(global_share_handle, CURLSHOPT_SHARE, i);
    curl_share_setopt(global_share_handle, CURLSHOPT_SHARE, CURL_LOCK_DATA_DNS);
    curl_share_setopt(global_share_handle, CURLSHOPT_SHARE, CURL_LOCK_DATA_SSL_SESSION);

    global_http_handle = curl_easy_init();
    if (global_http_handle == NULL) goto libcurl_init_fail;
    if (cookieFile && !ismc) {
        if (
            curl_easy_setopt(global_http_handle, CURLOPT_COOKIEFILE, "") != CURLE_OK
        ) goto libcurl_init_fail;
        if (
            curl_easy_setopt( global_http_handle, CURLOPT_COOKIEJAR, cookieFile)
            != CURLE_OK) goto libcurl_init_fail;
    }

    if(curl_easy_setopt(global_http_handle, CURLOPT_ENCODING, "") != CURLE_OK)
        goto libcurl_init_fail;

    if(
        curl_easy_setopt(global_http_handle, CURLOPT_SHARE, global_share_handle)
        != CURLE_OK) goto libcurl_init_fail;
    return;

libcurl_init_fail:
    i_printfExit(MSG_LibcurlNoInit);
}

void eb_curl_handle_cleanup(CURL *h)
{
    if (!h) return;
    curl_multi_remove_handle(global_multi_handle, h);
    curl_easy_cleanup(h);
}

void eb_curl_global_cleanup(void)
{
    CURL **handle_ptr;
    for (
        handle_ptr = curl_multi_get_handles(global_multi_handle);
        *handle_ptr;
        ++handle_ptr
    ) eb_curl_handle_cleanup(*handle_ptr);
    curl_multi_cleanup(global_multi_handle);
    global_multi_handle = NULL;
    curl_easy_cleanup(global_http_handle);
    global_http_handle = NULL;
    curl_share_cleanup(global_share_handle);
    global_share_handle = NULL;
    curl_global_cleanup();
}

static void setup_download(struct i_get *g);
static CURL *http_curl_init(struct i_get *g);
static size_t curl_header_callback(char *header_line, size_t size, size_t nmemb,
				   void *data);
static bool ftpConnect(struct i_get *g);
static bool gopherConnect(struct i_get *g);
static bool dataConnect(struct i_get *g);
static bool read_credentials(char *buffer);
static const char *message_for_response_code(int code);

/* string is allocated. Quotes are removed. No other processing is done.
 * You may need to decode %xx bytes or such. */
static char *find_http_header(struct i_get *g, const char *name)
{
	char *s, *t, *u, *v;
	int namelen = strlen(name);
	char *h = g->headers;
	if (!h)
		return NULL;
	for (s = h; *s; s = v) {
// find start of next line
		v = strchr(s, '\n');
		if (!v)
			break;
		++v;

// name: value
		t = strchr(s, ':');
		if (!t || t >= v)
			continue;
		u = t;
		while (u > s && isspaceByte(u[-1]))
			--u;
		if (u - s != namelen)
			continue;
		if (!memEqualCI(s, name, namelen))
			continue;

// This is a match
		++t;
		while (t < v && isspaceByte(*t)) ++t;
		u = v;
		while (u > t && isspaceByte(u[-1])) --u;
// remove quotes
		if (u - t >= 2 && *t == u[-1] && (*t == '"' || *t == '\''))
			++t, --u;
		if (u == t)
			return NULL;
		return pullString(t, u - t);
	}

	return NULL;
}

static void scan_http_headers(struct i_get *g, bool fromCallback)
{
	char *v;

	if (!g->content[0] && (v = find_http_header(g, "content-type"))) {
		strncpy(g->content, v, sizeof(g->content) - 1);
		caseShift(g->content, 'l');
		nzFree(v);
		debugPrint(3, "content %s", g->content);
		g->charset = strchr(g->content, ';');
		if (g->charset)
			*(g->charset)++ = 0;
		if (stringEqual(g->content, "text/html"))
			g->csp = true;
		else if (g->pg_ok && !cf->mt)
			cf->mt = findMimeByContent(g->content);
	}

	if (!g->cdfn && (v = find_http_header(g, "content-disposition"))) {
		char *s = strcasestr(v, "filename=");
		if (s && !strncmp(v, "attachment", 10)) {
			s += 9;
			if (*s == '"') {
				char *t;
				++s;
				t = strchr(s, '"');
				if (t)
					*t = 0;
			}
			g->cdfn = cloneString(s);
			debugPrint(4, "disposition filename %s", g->cdfn);
// I'm not ready to do this part yet.
#if 0
			if (g->pg_ok && !cf->mt)
				cf->mt = findMimeByFile(g->cdfn);
#endif
		}
		nzFree(v);
	}

	if (!g->hcl && (v = find_http_header(g, "content-length"))) {
                long long cl = 0;
		sscanf(v, "%lld", &cl);
// be explicit in case curl_off_t changes
                g->hcl = (curl_off_t) cl;
		nzFree(v);
		if (g->hcl)
			debugPrint(3, "content length %lld", g->hcl);
	}

	if (!g->etag && (v = find_http_header(g, "etag"))) {
		g->etag = v;
		debugPrint(4, "etag %s", g->etag);
	}

	if (g->cacheable && (v = find_http_header(g, "cache-control"))) {
		caseShift(v, 'l');
		if (strstr(v, "no-cache")) {
			g->cacheable = false;
			debugPrint(4, "no cache");
		}
		nzFree(v);
	}

	if (g->cacheable && (v = find_http_header(g, "pragma"))) {
		caseShift(v, 'l');
		if (strstr(v, "no-cache")) {
			g->cacheable = false;
			debugPrint(4, "no cache");
		}
		nzFree(v);
	}

	if (!g->modtime && (v = find_http_header(g, "last-modified"))) {
		g->modtime = parseHeaderDate(v);
		if (g->modtime)
			debugPrint(4, "mod date %s", v);
		nzFree(v);
	}
	if (!g->auth_realm[0] && (v = find_http_header(g, "WWW-Authenticate"))) {
		char *realm, *end;
		if ((realm = strcasestr(v, "realm="))) {
			realm += 6;
			if (realm[0] == '"' || realm[0] == '\'') {
				end = strchr(realm + 1, realm[0]);
				realm++;
			} else {
				/* look for space if unquoted */
				end = strchr(realm, ' ');
			}
			if (end) {
				unsigned sz = end - realm;
				if (sz > sizeof(g->auth_realm) - 1)
					sz = sizeof(g->auth_realm) - 1;
				memcpy(g->auth_realm, realm, sz);
				g->auth_realm[sz] = 0;
			} else {
				strncpy(g->auth_realm, realm,
					sizeof(g->auth_realm) - 1);
			}
			debugPrint(4, "auth realm %s", g->auth_realm);
		}
		nzFree(v);
	}

	if (fromCallback)
		return;

	if (!g->newloc && (v = find_http_header(g, "location"))) {
// as though a user had typed it in
		unpercentHost(v);
		g->newloc = v;
	}

	if (!g->newloc && (v = find_http_header(g, "refresh"))) {
		int delay;
		if (parseRefresh(v, &delay)) {
			unpercentHost(v);
			g->newloc = v;
			g->newloc_d = delay;
			v = NULL;
		}
		nzFree(v);
	}
}

/*********************************************************************
Forget the headers of the previous reply, and everything that
scan_http_headers() derived from them.
One transfer can carry several header blocks, each starting with a status line:
the reply of a proxy to CONNECT, informational replies such as
100 Continue or 103 Early Hints, and the 401 of an authentication round.
Only the last block describes the body.
scan_http_headers() keeps the first value it finds for each field,
so clear the fields as well as the text, or an earlier block would win.
Leave cacheable and the mime type of the frame alone;
they depend on the url too, not only on these headers.
*********************************************************************/

static void reset_header_state(struct i_get *g)
{
	nzFree0(g->headers);
	g->headers = initString(&g->headers_len);
	g->content[0] = 0;
	g->charset = 0;
	g->csp = false;
	g->hcl = 0;
	nzFree0(g->cdfn);
	g->modtime = 0;
	nzFree0(g->etag);
	g->auth_realm[0] = 0;
// Those headers may have set download state 1, which offers a download
// once the body arrives. Clear it.
// In an http transfer only the header callback sets state 1.
	if (g->down_state == 1)
		g->down_state = 0;
}

// Tell whether a status line announces an informational reply, 100 to 199.
static bool interim_status(const char *line, size_t len)
{
	const char *s = memchr(line, ' ', len);
	return s && len - (s - line) >= 4 && s[1] == '1' &&
	    isdigitByte(s[2]) && isdigitByte(s[3]);
}

static void i_get_free(struct i_get *g, bool nodata)
{
	if (nodata) {
		nzFree0(g->buffer);
		g->length = 0;
	}
	nzFree(g->headers);
	nzFree(g->urlcopy);
	nzFree(g->cdfn);
	nzFree(g->etag);
	nzFree(g->newloc);
	nzFree(g->misprot);
	cnzFree(g->down_file);
// should not be necessary, but just to be safe:
	g->headers = g->urlcopy = g->cdfn = g->etag = g->newloc = g->misprot = 0;
	g->down_file = 0;
	if (g->down_fd > 0) {
		close(g->down_fd);
		g->down_fd = 0;
	}
}

/* actually run the curl request, http or ftp or whatever */
static bool fetch_internet(struct i_get *g)
{
    bool rc;
    int transfers;
    g->buffer = initString(&g->length);
    g->headers = initString(&g->headers_len);
    rc = curl_multi_add_handle(global_multi_handle, g->h) == CURLM_OK;
    g->state = TRANSFER_STATE_RUNNING;
    if (g->foreground) while (g->state != TRANSFER_STATE_COMPLETE) transferPoll(200, &transfers);
    return rc;
}

/*********************************************************************
Callback used by libcurl. Captures data from http, ftp, pop3, gopher.
download states, in down_state:
-1 user aborted the download
0 standard in-memory download
1 download but stop and ask user if he wants to download to disk
2 disk download in foreground
3 disk download parent thread
4 disk download child thread
5 disk download before the thread is spawned
6 mime type says this should be a stream
*********************************************************************/

size_t
eb_curl_callback(char *incoming, size_t size, size_t nitems, void *data)
{
        struct i_get *g = data;
	size_t num_bytes = nitems * size;
	int dots1, dots2, rc = 0;

	if (g->down_state == 1 && g->is_http) {
/* don't do a download unless the code is 200. */
		curl_easy_getinfo(g->h, CURLINFO_RESPONSE_CODE, &(g->code));
		if (g->code != 200)
			g->down_state = 0;
	}

	if (g->down_state == 1) {
		if (g->hcl == 0) {
// http should always set http content length, this is just for ftp.
// And ftp downloading a file always has state = 1 on the first data block.
			curl_easy_getinfo(g->h,
					  CURLINFO_CONTENT_LENGTH_DOWNLOAD_T,
					  &g->hcl);
			if (g->hcl < 0)
				g->hcl = 0;
		}

/* state 1, first data block, ask the user */
		setup_download(g);
		if (g->down_state == 0)
			goto showdots;
		if (g->down_state == -1 || g->down_state == 5)
			return -1;
	}

	if (g->down_state == 2 || g->down_state == 4) {
/*********************************************************************
Write should always finish completely, if it's to disk.
Unless we run out of space, then it will be a partial write,
with errno 0, since we did successfully write data, and ernno = 0 isn't helpful.
Write again to get the actual errno.
Also, nfs or samba or other situations may indeed have a partial write,
which is successful, and then expect to write again.
So the safest is to put it in a loop.
*********************************************************************/
		size_t remaining = num_bytes;
		const char *p = incoming;
		while(remaining) {
			rc = write(g->down_fd, p, remaining);
			if(rc <= 0) break;
			remaining -= rc, p += rc;
		}
		if (rc > 0) { // last write succeeded
			if (g->down_state == 4) {
#if 0
// Deliberately delay background download, to get several running in parallel
// for testing purposes.
				if (g->down_length == 0)
					sleep(12);
				g->down_length += rc;
#endif
				return num_bytes;
			}
			goto showdots;
		}
		if (g->length >= CHUNKSIZE && showProgress == 'd'
		    && !g->down_force)
			nl();	// We printed dots, so terminate with newline
		g->length = 0;
		i_printf(MSG_NoWrite2, g->down_file,
		errno ? strerror(errno) : "???");
		nl();
		if (g->down_state == 2) {
// has to be the foreground http thread, so ok to call setError,
// which is not threadsafe.
			setError(MSG_DownAbort);
		}
		return -1;
	}

showdots:
	dots1 = g->length / CHUNKSIZE;
	if (g->down_state == 0)
		stringAndBytes8(&g->buffer, &g->length, incoming, num_bytes);
	else
		g->length += num_bytes;
	dots2 = g->length / CHUNKSIZE;
// showing dots in parallel background download threads
// gets jumbled and doesn't mean anything.
	if (showProgress != 'q' && dots1 < dots2 && !g->down_force) {
		if (showProgress == 'd') {
			for (; dots1 < dots2; ++dots1)
				putchar('.');
			fflush(stdout);
		}
		if (showProgress == 'c' && g->hcl)
			printf("%d/%d\n", dots2,
			       (int)((g->hcl + CHUNKSIZE - 1) / CHUNKSIZE));
	}
	return num_bytes;
}

/* We want to be able to abort transfers when SIGINT is received. 
 * During data transfers, libcurl ignores EINTR.  So there's no obvious way
 * to abort a transfer on SIGINT.
 * However, libcurl does call a function periodically, to indicate the
 * progress of the transfer.  If the progress function returns a non-zero
 * value, then libcurl aborts the transfer.  The nice thing about libcurl
 * is that it uses timeouts when reading and writing.  It won't block
 * forever in some system call.
 * We can be certain that libcurl will, in fact, call the progress function
 * periodically.
 * Note: libcurl doesn't start calling the progress function until after the
 * connection is made.  So it can block indefinitely during connect().
 * All of the progress arguments to the function are unused. */

static int
curl_progress(void *data_p, curl_off_t dl_total, curl_off_t dl_now,
	curl_off_t ul_total, curl_off_t ul_now)
{
	struct i_get *g = data_p;
	int ret = 0;
// ^c will interrupt an http or ftp download but not a background download
        (void) dl_total;
        (void) dl_now;
        (void) ul_total;
        (void) ul_now;

	if (intFlag && g->down_force != 1) {
		if (g->down_force == 0)
			i_puts(MSG_Interrupted);
		ret = 1;
	}
	return ret;
}

static void
unpackUploadedFile(const char *post, const char *boundary,
		   char **postb, int *postb_l)
{
	static const char message64[] = "Content-Transfer-Encoding: base64";
	const int boundlen = strlen(boundary);
	const int m64len = strlen(message64);
	char *post2;
	char *b1, *b2, *b3, *b4;	/* boundary points */
	int unpack_ret;

	*postb = 0;
	*postb_l = 0;
	if (!strstr(post, message64))
		return;

	post2 = cloneString(post);
	b2 = strstr(post2, boundary);
	while (true) {
		b1 = b2 + boundlen;
		if (*b1 != '\r')
			break;
		b1 += 2;
		b1 = strstr(b1, "Content-Transfer");
		b2 = strstr(b1, boundary);
		if (memcmp(b1, message64, m64len))
			continue;
		b1 += m64len - 6;
		strcpy(b1, "8bit\r\n\r\n");
		b1 += 8;
		b1[0] = b1[1] = ' ';
		b3 = b2 - 4;

		b4 = b3;
		unpack_ret = base64Decode(b1, &b4);
		if (unpack_ret != GOOD_BASE64_DECODE)
			mail64Error(unpack_ret);
		/* Should we *really* keep going at this point? */
		strmove(b4, b3);
		b2 = b4 + 4;
	}

	b1 += strlen(b1);
	*postb = post2;
	*postb_l = b1 - post2;
}

// Date format is:    Mon, 03 Jan 2000 21:29:33 GMT|[+-]nnnn
			// Or perhaps:     Sun Nov  6 08:49:37 1994
// or perhaps: 1994-11-06 08:49:37.nnnnZ
// or perhaps 06-Jun-2018 21:47:09 +nnnn
time_t parseHeaderDate(const char *date)
{
	static const char *const months[12] = {
		"Jan", "Feb", "Mar", "Apr", "May", "Jun",
		"Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
	};
	time_t t = 0;
	int zone = 0;
	time_t now = 0;
	int y;			// the type of format, 0 through 3
	int m;			// month
	struct tm *temptm = NULL;
	struct tm tm;
	long utcoffset = 0;
	const char *date0 = date;	// remember for debugging
	memset(&tm, 0, sizeof(struct tm));
	tm.tm_isdst = -1;

	now = time(NULL);
	temptm = localtime(&now);
	if (temptm == NULL)
		goto fail;
	utcoffset = temptm->tm_gmtoff;

	if (isdigitByte(date[0]) && isdigitByte(date[1]) &&
	    date[2] == '-' && isalphaByte(date[3])) {
		y = 3;
		tm.tm_mday = atoi(date);
		date += 3;
		for (m = 0; m < 12; m++)
			if (memEqualCI(date, months[m], 3))
				goto f5;
		goto fail;
f5:
		tm.tm_mon = m;
		date += 3;
		if (*date != '-' || !isdigitByte(date[1]))
			goto fail;
		tm.tm_year = atoi(date + 1) - 1900;
		date += 5;
		while (*date == ' ')
			++date;
		goto f3;
	}

	if (isdigitByte(date[0]) && isdigitByte(date[1]) &&
	    isdigitByte(date[2]) && isdigitByte(date[3]) && date[4] == '-') {
		y = 2;
		tm.tm_year = atoi(date + 0) - 1900;
		tm.tm_mon = atoi(date + 5) - 1;
		tm.tm_mday = atoi(date + 8);
		date += 11;
		goto f3;
	}

/* skip past day of the week */
	date = strchr(date, ' ');
	if (!date)
		goto fail;
	date++;

	if (isdigitByte(*date)) {	/* first format */
		y = 0;
		if (isdigitByte(date[1])) {
			tm.tm_mday = (date[0] - '0') * 10 + date[1] - '0';
			date += 2;
		} else {
			tm.tm_mday = *date - '0';
			++date;
		}
		if (*date != ' ' && *date != '-')
			goto fail;
		++date;
		for (m = 0; m < 12; m++)
			if (memEqualCI(date, months[m], 3))
				goto f1;
		goto fail;
f1:
		tm.tm_mon = m;
		date += 3;
		if (*date == ' ') {
			date++;
			if (!isdigitByte(date[0]) || !isdigitByte(date[1]) ||
			    !isdigitByte(date[2]) || !isdigitByte(date[3]))
				goto fail;
			tm.tm_year =
			    (date[0] - '0') * 1000 + (date[1] - '0') * 100 +
			    (date[2] - '0') * 10 + date[3] - '0' - 1900;
			date += 4;
		} else if (*date == '-') {
			/* Sunday, 06-Nov-94 08:49:37 GMT */
			date++;
			if (!isdigitByte(date[0]) || !isdigitByte(date[1]))
				goto fail;
			if (!isdigitByte(date[2])) {
				tm.tm_year =
				    (date[0] >=
				     '7' ? 1900 : 2000) + (date[0] - '0') * 10 +
				    date[1] - '0' - 1900;
				date += 2;
			} else {
				tm.tm_year = atoi(date) - 1900;
				date += 4;
			}
		} else
			goto fail;
		if (*date != ' ')
			goto fail;
		date++;
	} else {
/* second format */
		y = 1;
		for (m = 0; m < 12; m++)
			if (memEqualCI(date, months[m], 3))
				goto f2;
		goto fail;
f2:
		tm.tm_mon = m;
		date += 3;
		while (*date == ' ')
			date++;
		if (!isdigitByte(date[0]))
			goto fail;
		tm.tm_mday = date[0] - '0';
		date++;
		if (*date != ' ') {
			if (!isdigitByte(date[0]))
				goto fail;
			tm.tm_mday = tm.tm_mday * 10 + date[0] - '0';
			date++;
		}
		if (*date != ' ')
			goto fail;
		date++;
	}

f3:
/* ready to crack time */
	if (!isdigitByte(date[0]) || !isdigitByte(date[1]))
		goto fail;
	tm.tm_hour = (date[0] - '0') * 10 + date[1] - '0';
	date += 2;
	if (*date != ':')
		goto fail;
	date++;
	if (!isdigitByte(date[0]) || !isdigitByte(date[1]))
		goto fail;
	tm.tm_min = (date[0] - '0') * 10 + date[1] - '0';
	date += 2;
	if (*date != ':')
		goto fail;
	date++;
	if (!isdigitByte(date[0]) || !isdigitByte(date[1]))
		goto fail;
	tm.tm_sec = (date[0] - '0') * 10 + date[1] - '0';
	date += 2;
	if (y == 2)
		goto f4;

	if (y == 1) {
/* year is at the end */
		if (*date != ' ')
			goto fail;
		date++;
		if (!isdigitByte(date[0]) || !isdigitByte(date[1]) ||
		    !isdigitByte(date[2]) || !isdigitByte(date[3]))
			goto fail;
		tm.tm_year =
		    (date[0] - '0') * 1000 + (date[1] - '0') * 100 + (date[2] -
								      '0') *
		    10 + date[3] - '0' - 1900;
		date += 4;
	}

	if (*date != ' ' && *date)
		goto fail;

	while (*date == ' ')
		++date;
	if ((*date == '+' || *date == '-') &&
	    isdigitByte(date[1]) && isdigitByte(date[2]) &&
	    isdigitByte(date[3]) && isdigitByte(date[4])) {
		zone = 10 * (date[1] - '0') + date[2] - '0';
		zone *= 60;
		zone += 10 * (date[3] - '0') + date[4] - '0';
		zone *= 60;
/* adjust to gmt */
		if (*date == '+')
			zone = -zone;
	}

f4:
	t = mktime(&tm);
// Watch out for 4 byte time overflow, in the year 2038.
// But it's happening now, with cookies set to expire in the future.
// We need a portable 64-bit solution.
// Until then, this is a kludge.
	if (t != (time_t) - 1 &&
(sizeof(time_t) > 4 || t <= 0x7fff0000))
		return t + zone + utcoffset;
	debugPrint(3, "parseHeaderDate unable to time convert %s", date0);
// I guess this is better than failing.
		return 0x7fff0000;

fail:
	debugPrint(3, "parseHeaderDate fails on %s", date0);
	return 0;
}

bool parseRefresh(char *ref, int *delay_p)
{
	int delay = 0;
	char *u = ref;
	if (isdigitByte(*u))
		delay = atoi(u);
	while (isdigitByte(*u) || *u == '.')
		++u;
	if (*u == ';')
		++u;
	while (*u == ' ')
		++u;
	if (memEqualCI(u, "url=", 4)) {
		char qc;
		u += 4;
		while (isspaceByte(*u))
			++u;
		qc = *u;
		if (qc == '"' || qc == '\'')
			++u;
		else
			qc = 0;
		strmove(ref, u);
		u = ref + strlen(ref);
		if (u > ref && u[-1] == qc)
			u[-1] = 0;
		debugPrint(3, "delay %d %s", delay, ref);
/* avoid the obvious infinite loop */
		if (sameURL(ref, cf->fileName)) {
			*delay_p = 0;
			return false;
		}
		*delay_p = delay;
		return true;
	}
/* A delay and no url means reload this page after delay seconds.
 * That is legal html, not garbled. We just don't refresh ourselves,
 * the same way we don't follow a refresh back to the current url. */
	if (isdigitByte(*ref) && !*u) {
		debugPrint(3, "refresh self after %d seconds, ignored", delay);
		*delay_p = 0;
		return false;
	}
	i_printf(MSG_GarbledRefresh, ref);
	*delay_p = 0;
	return false;
}

bool shortRefreshDelay(const char *r, int d)
{
/* the value 10 seconds is somewhat arbitrary */
	if (d < 10)
		return true;
	i_printf(MSG_RedirectDelayed, r, d);
	return false;
}

// encode the url, if it was supplied by the user.
// Otherwise just make a copy.
// Either way there is room for one more char at the end.
static void urlSanitize(struct i_get *g, const char *post)
{
	const char *portloc;
	const char *url = g->url;

	if (g->uriEncoded && !looksPercented(url, post)) {
// this test is limited to characters that really really shouldn't be there.
		debugPrint(3, "Warning, url %s doesn't look encoded", url);
		g->uriEncoded = false;
	}

	if (!g->uriEncoded) {
		g->urlcopy = percentURL(url, post);
		g->urlcopy_l = strlen(g->urlcopy);
	} else {
		char *frag;
		if (post)
			g->urlcopy_l = post - url;
		else
			g->urlcopy_l = strlen(url);
		g->urlcopy = allocMem(g->urlcopy_l + 2);
		strncpy(g->urlcopy, url, g->urlcopy_l);
		g->urlcopy[g->urlcopy_l] = 0;
// percentURL strips off the hash, so we need to here.
		frag = findHash(g->urlcopy);
		if (frag)
			*frag = 0;
	}

// get rid of : in http://this.that.com:/path, curl can't handle it.
	getPortLocURL(g->urlcopy, &portloc, 0);
	if (portloc && !isdigitByte(portloc[1])) {
		const char *s = portloc + strcspn(portloc, "/?#\1");
		strmove((char *)portloc, s);
		g->urlcopy_l = strlen(g->urlcopy);
	}
}

/* Match header names at line boundaries, not inside header values. */
static bool hasCustomHeader(const char *headers, const char *name)
{
	const size_t len = strlen(name);
	const char *end;

	while (headers && *headers) {
		end = strchr(headers, '\n');
		if (!end)
			break;
		if ((size_t)(end - headers) >= len &&
		    memEqualCI(headers, name, len))
			return true;
		headers = end + 1;
	}
	return false;
}

void httpConnectCb(struct i_get *g)
{
    httpConnect(g);
}

void ftpConnectCb(struct i_get *g)
{
    ftpConnect(g);
}

void gopherConnectCb(struct i_get *g)
{
    gopherConnect(g);
}

bool httpConnect(struct i_get *g)
{
    const char *url = g->url;
    char *cacheData = NULL;
    int cacheDataLen = 0;
    CURL *h; // the curl http handle
    char *referrer = NULL;
    CURLcode curlret = CURLE_OK;
    struct curl_slist *custom_headers = NULL;
    const struct MIMETYPE *mt;
    char *creds_buf = g->creds;
    bool still_fetching = true;
    char prot[MAXPROTLEN], host[MAXHOSTLEN];
    const char *post, *s;
    char *postb = NULL;
    int postb_l = 0;
    bool transfer_status = false;
    bool proceed_unauthenticated = false;
    bool post_request = false;
    bool head_request = false;
    bool local2 = hlocal;
    uchar sxfirst = 0;
    int n;

    redirect_count = 0;
    if (!getProtHostURL(url, prot, host)) {
// only the foreground http thread uses setError,
// the traditional /bin/ed error system.
        if (g->foreground)
            setError(MSG_DomainEmpty);
        return false;
    }

// data is like no other protocol
    if(stringEqual(prot, "data"))
        return dataConnect(g);

// plugins can only be ok from one thread, the interactive thread
// that calls up web pages at the user's behest.
// None of this machinery need be threadsafe.
    if (g->pg_ok && (cf->mt = mt = findMimeByURL(url, &sxfirst)) &&
        !(mt->from_file | mt->down_url) && !(mt->outtype && g->playonly)) {
        char *f;
        urlSanitize(g, 0);
mimestream:
        redirect_count = 0;
// don't have to fetch the data, the program can handle it.
        nzFree0(g->buffer);
        g->code = 200;
        f = g->urlcopy;
        if (mt->outtype) {
            int templength;
            runPluginCommand(mt, f, 0, 0, 0, &g->buffer,
                     &templength);
            g->length = templength;
            cf->render1 = true;
            if (sxfirst)
                cf->render2 = true;
#if 0
/* a plugin takes data from a URL and generates html.
   It is not a local file, and we don't need to tack .html on the end.
   To do so would only confuse. Especially in the Chrome rendering protocol.
   chrmrndr://https://this.that.come/file.html.html.browse */
            if(mt->outtype == 'h') addToFilename(".html");
            if(mt->outtype == 't') addToFilename(".txt");
#endif
            i_get_free(g, false);
        } else {
            runPluginCommand(mt, f, 0, 0, 0, 0, 0);
            i_get_free(g, true);
        }
        return true;
    }

/* Pull user password out of the url */
    n = getCredsURL(url, creds_buf);
    if (n == 1) {
        if (g->foreground)
            setError(MSG_UserNameLong, MAXUSERPASS);
        return false;
    }
    if (n == 2) {
        if (g->foreground)
            setError(MSG_PasswordLong, MAXUSERPASS);
        return false;
    }
    unpercentString(creds_buf);

    if (!curlActive) {
        eb_curl_global_init();
        cookiesFromJar();
        setupEdbrowseCache();
    }

    if (stringEqualCI(prot, "http") || stringEqualCI(prot, "https")) {
        ; /* ok for now */
    } else if (stringEqualCI(prot, "gopher") || stringEqualCI(prot, "gophers")) {
        return gopherConnect(g);
    } else if (stringEqualCI(prot, "ftp") ||
           stringEqualCI(prot, "ftps") ||
           stringEqualCI(prot, "scp") ||
           stringEqualCI(prot, "tftp") || stringEqualCI(prot, "sftp")) {
        return ftpConnect(g);
    } else {
        if (g->foreground)
            setError(MSG_WebProtBad, prot, "edbrowse");
        else if (debugLevel >= 3) {
            i_printf(MSG_WebProtBad, prot, "edbrowse");
            nl();
        }
        return false;
    }

    if (g->state == TRANSFER_STATE_INIT) {
        g->cb = httpConnectCb;
        h = http_curl_init(g);
    } else {
        h = g->h;
        goto http_transfer_running;
    }

    if (!h) { // should never happen
        i_get_free(g, false);
        return false;
    }

// If we just accept */*, some sites don't work:   https://crates.io
    custom_headers = curl_slist_append(custom_headers, "Accept: text/html,application/xhtml+xml,*/*;q=0.8");
    if (custom_headers == NULL)
        i_printfExit(MSG_NoMem);
/* "Expect:" header causes some servers to lose.  Disable it. */
    custom_headers = curl_slist_append(custom_headers, "Expect:");
    if (custom_headers == NULL)
        i_printfExit(MSG_NoMem);
    if (httpLanguage &&
        !hasCustomHeader(g->custom_h, "Accept-Language:")) {
        custom_headers =
            curl_slist_append(custom_headers, httpLanguage);
        if (custom_headers == NULL)
            i_printfExit(MSG_NoMem);
    }

    post = strchr(url, '\1');
    postb = 0;
    urlSanitize(g, post);

    if (post) {
        post_request = true;
        post++;

        if (!strncmp(post, "`mfd~", 5)) {
            int multipart_header_len = 0;
            char *multipart_header =
                initString(&multipart_header_len);
            char thisbound[24];
            post += 5;
            stringAndString(&multipart_header,
                    &multipart_header_len,
                    "Content-Type: multipart/form-data; boundary=");
            s = strchr(post, '\r');
            stringAndBytes(&multipart_header, &multipart_header_len,
                       post, s - post);
            custom_headers =
                curl_slist_append(custom_headers, multipart_header);
            if (custom_headers == NULL)
                i_printfExit(MSG_NoMem);
            // curl_slist_append made a copy of multipart_header.
            nzFree(multipart_header);
            memcpy(thisbound, post, s - post);
            thisbound[s - post] = 0;
            post = s + 2;
            unpackUploadedFile(post, thisbound, &postb, &postb_l);
        } else if(!strncmp(post, "`b64+", 5)) {
// base64 decode the data - this is how we can send nulls in post data.
// this is used by xhr with data a Uint8Array.
            postb = cloneString(post + 5);
            int k = strlen(postb);
            char *postb_end = postb + k;
            base64Decode(postb, &postb_end);
            postb_l = postb_end - postb;
        } else if(strchr(post, '\n')) {
// newlines indicate plain text, not url encoded.
// But if some other content-type is specified, don't override.
            if (!g->custom_h || !strcasestr(g->custom_h, "content-type:")) {
                custom_headers =
                    curl_slist_append(custom_headers, "Content-Type: text/plain");
                if (custom_headers == NULL)
                    i_printfExit(MSG_NoMem);
            }
        }
        curlret = curl_easy_setopt(h, CURLOPT_POSTFIELDS,
                       (postb_l ? postb : post));
        if (curlret != CURLE_OK)
            goto curl_fail;
        curlret =
            curl_easy_setopt(h, CURLOPT_POSTFIELDSIZE,
                     postb_l ? (unsigned)postb_l : strlen(post));
        if (curlret != CURLE_OK)
            goto curl_fail;
    } else {
        curlret = curl_easy_setopt(h, CURLOPT_HTTPGET, 1l);
        if (curlret != CURLE_OK)
            goto curl_fail;
    }

    if (sendReferrer && isURL(g->thisfile) &&
        (memEqualCI(g->thisfile, "http:", 5)
         || memEqualCI(g->thisfile, "https:", 6))) {
        char *p, *p2, *p3;
        referrer = cloneString(g->thisfile);
// lop off post data
        p = strchr(referrer, '\1');
        if (p)
            *p = 0;
        debrowseFilename(referrer, true);
// excise login:password
        p = strchr(referrer, ':');
        ++p;
        if (*p == '/') ++p;
        if (*p == '/') ++p;
        p2 = strchr(p, '@');
        p3 = strchr(p, '/');
        if (p2 && (!p3 || p2 < p3))
            strmove(p, p2 + 1);
// The current protocol should be http or https, we cleared out everything else.
// But https to http is not allowed.   RFC 2616, section 15.1.3
        p = strchr(referrer, ':');
        if (strlen(prot) == 4 && p - referrer == 5)
            nzFree0(referrer);
    }
// We keep the same referrer even after redirections, which I think is right.
// That's why it's here instead of inside the loop.
    curlret = curl_easy_setopt(h, CURLOPT_REFERER, referrer);
    if (curlret != CURLE_OK)
        goto curl_fail;

// look for custom headers from the calling function
    if (g->custom_h) {
        const char *u, *v;
        u = g->custom_h;
        while (*u) {
            int d;
            char *w;
            v = strchr(u, '\n');
            if (!v)
                break;
            d = v - u;
            w = allocMem(d + 1);
            memcpy(w, u, d);
            w[d] = 0;
            custom_headers = curl_slist_append(custom_headers, w);
            if (custom_headers == NULL)
                i_printfExit(MSG_NoMem);
            debugPrint(4, "custom %s", w);
            nzFree(w);
            u = v + 1;
        }
    }

    curlret = curl_easy_setopt(h, CURLOPT_HTTPHEADER, custom_headers);
    if (curlret != CURLE_OK)
        goto curl_fail;
    curlret = setCurlURL(h, g->urlcopy);
    if (curlret != CURLE_OK)
        goto curl_fail;

/* If we have a username and password, then tell libcurl about it.
* libcurl won't send it to the server unless server gave a 401 response.
* Libcurl selects the most secure form of auth provided by server.
*/

    if (stringEqual(creds_buf, ":"))
        getUserPass(g->urlcopy, creds_buf, false);
// If the URL didn't have user and password, and getUserPass failed,
// then creds_buf = ":".
    curlret = curl_easy_setopt(h, CURLOPT_USERPWD, creds_buf);
    if (curlret != CURLE_OK) goto curl_fail;

/* We are ready to make a transfer.  Here is where it gets complicated.
* At the top of the loop, we perform the HTTP request.  It may fail entirely
* (I.E., libcurl returns an indicator other than CURLE_OK).
* We may be redirected.  Edbrowse needs finer control over the redirection
* process than libcurl gives us.
* Decide whether to accept the redirection, using the following criteria.
* Does user permit redirects?  Will we exceed maximum allowable redirects?
* We may be asked for authentication.  In that case, grab username and
* password from the user.  If the server accepts the username and password,
* then add it to the list of authentication records.  */

    if (!post_request && (g->headrequest || presentInCache(g->urlcopy))) {
        head_request = true;
        curl_easy_setopt(h, CURLOPT_NOBODY, 1l);
    }

http_transfer_running:
    still_fetching = true;
    while (still_fetching == true) {
        char *redir = NULL;

// recheck the url after a redirect
        if (redirect_count && g->pg_ok &&
            (cf->mt = mt = findMimeByURL(g->urlcopy, &sxfirst)) &&
            !(mt->from_file | mt->down_url) &&
            !(mt->outtype && g->playonly)) {
            eb_curl_handle_cleanup(h);
            goto mimestream;
        }
// We also get called on a completed transfer
        if (g->state == TRANSFER_STATE_COMPLETE) goto http_transfer_complete;
        if (head_request && g->down_force == 1) {
            curl_easy_setopt(h, CURLOPT_NOBODY, 0l);
            head_request = false;
        }

        if (g->down_force == 1)
            truncate0(g->down_file, g->down_fd);

perform:
        g->is_http = g->cacheable = true;
        if (local2) {
            g->buffer = initString(&g->length);
            g->headers = initString(&g->headers_len);
            g->code = 200;
            if (head_request) {
                curlret = CURLE_OK;
            } else {
                curlret = CURLE_COULDNT_CONNECT;
                i_puts(MSG_NotInCache);
            }
        } else {
            if (!fetch_internet(g)) {
                curlret = CURLE_COULDNT_CONNECT; // todo: actually handle the correct error
                goto curl_fail;
            }
            return true;
        }
http_transfer_complete:
        curlret = g->curl_code;
        if (!local2) scan_http_headers(g, false);
        if (g->down_state == 6) {
// Header has indicated a plugin by content type or protocol or suffix.
            eb_curl_handle_cleanup(h);
            mt = cf->mt;
            goto mimestream;
        }

/*********************************************************************
If the desired file is in cache for some reason, and we issued the head request,
and it is application, or some such that triggers a download, then state = 1,
but no data is forthcoming, and the user was never asked if he wants
to download, so state is still 1.
So ask, and then look at state.
If state is nonzero, sorry, I'm not taking the file from cache,
not yet, just because it's a whole bunch of new code.
We don't generally store our downloaded files in cache anyways,
they go where they go, so this doesn't come up very often.
*********************************************************************/

        if (head_request) {
            if (g->down_state == 1) {
                setup_download(g);
/* now we have our answer */
            }

            if (g->down_state != 0) {
                curl_easy_setopt(h, CURLOPT_NOBODY, 0l);
                head_request = false;
                debugPrint(3, "switch to get for download %d",
                       g->down_state);
            }

            if (g->down_state == 2) {
                curl_easy_getinfo(h, CURLINFO_RESPONSE_CODE,
                          &g->code);
                if (g->code == 200)
                    goto perform;
                g->down_state = 0;
            }
        }

        if (g->down_state == 5) {
// user has directed a download of this file in the background.
// We spawn a thread to do this, then return, but g could go away
// before the child thread has a chance to read its contents.
            static struct i_get g0;
            nzFree0(g->buffer);
            g->length = 0;
            g0 = *g; // structure copy
            if (custom_headers)
                curl_slist_free_all(custom_headers);
            eb_curl_handle_cleanup(h);
            nzFree(postb);
            nzFree(referrer);

/*********************************************************************
Here's a corner case. Download www.foo.bar/bas in the background.
In buffers.c we notice it has no protocol, but it looks like a url,
so for your convenience I prepend http://
g0.url is now an allocated string.
I pass it to the background thread and return, but as soon as I return,
the string is freed. The child thread is looking at a garbage url.
Against this possibility, I have to make a copy.
I put it in misprot, for missing protocol,
which is the only reason we might need to do this.
Don't forget to free it in i_get_free().
*********************************************************************/

            g0.misprot = cloneString(g0.url);
            g0.url = g0.misprot;
            return httpConnectBack1(&g0);
        }

        if (g->down_state == 3 || g->down_state == -1) {
            i_get_free(g, true);
            eb_curl_handle_cleanup(h);
            nzFree(referrer);
            return false;
        }

        if (g->down_state == 4) {
            bool r = true;
            if (curlret != CURLE_OK) {
                r = false;
                ebcurl_setError(curlret, g->urlcopy, 1,
                        g->error);
            } else {
                curl_easy_getinfo(h, CURLINFO_RESPONSE_CODE,
                          &(g->code));
                if (g->code != 200) {
                    r = false;
                } else {
                    i_printf(MSG_DownSuccess);
                    printf(": %s\n", g->down_file2);
                }
            }
            if (custom_headers)
                curl_slist_free_all(custom_headers);
            eb_curl_handle_cleanup(h);
            nzFree(postb);
            nzFree(referrer);
            i_get_free(g, true);
            return r;
        }

        if (g->length >= CHUNKSIZE && showProgress == 'd'
            && !g->down_force)
            nl(); // We printed dots, so terminate with newline

        if (g->down_state == 2) {
            close(g->down_fd);
            i_get_free(g, true);
            setError(curlret ? MSG_DownAbort : MSG_DownSuccess);
            curl_easy_cleanup(h);
            nzFree(referrer);
            return false;
        }

        if (curlret != CURLE_OK) {
            if (!head_request || g->headrequest)
                goto curl_fail;
            ebcurl_setError(curlret, g->urlcopy, 1, g->error);
            debugPrint(3, "switch from head to get");
            curl_easy_setopt(h, CURLOPT_NOBODY, 0l);
            head_request = false;
            goto perform;
        }
// get http code
        if(!local2)
            curl_easy_getinfo(h, CURLINFO_RESPONSE_CODE, &g->code);
        if (curlret != CURLE_OK)
            goto curl_fail;

        if (g->tsn)
            debugPrint(3, "thread %d http code %ld", g->tsn,
                   g->code);
        else
            debugPrint(3, "http code %ld", g->code);

/* refresh header is an alternate form of redirection */
        if (g->newloc && g->newloc_d >= 0) {
            if (shortRefreshDelay(g->newloc, g->newloc_d)) {
                g->code = 302;
            } else {
                nzFree0(g->newloc);
            }
        }

        redir = g->newloc;
        g->newloc = 0;

        if (allowRedirection &&
            ((g->code >= 301 && g->code <= 303) ||
             (g->code >= 307 && g->code <= 308))) {
            if (redir) {
                char *new_redir = resolveURL(g->urlcopy, redir);
                nzFree(redir);
                redir = new_redir;
            }
            still_fetching = false;
            if (redir == NULL) {
                /* Redirected, but we don't know where to go. */
                i_printf(MSG_RedirectNoURL, g->code);
                transfer_status = true;
            } else if (redirect_count >= 10) {
                i_puts(MSG_RedirectMany);
                transfer_status = true;
                nzFree(redir);
            } else {    /* redirection looks good. */
                strcpy(creds_buf, ":"); /* Flush stale data. */
                nzFree(g->urlcopy);
                g->urlcopy = redir;
                g->urlcopy_l = strlen(g->urlcopy);
                redir = NULL;

/* Convert POST request to GET request after redirection. */
/* This should only be done for 301 through 303 */
                if (g->code < 307) {
                    curl_easy_setopt(h, CURLOPT_HTTPGET, 1l);
                    post_request = false;
                }
/* I think there is more work to do for 307 308,
 * pasting the prior post string onto the new URL. Not sure about this. */

                getUserPass(g->urlcopy, creds_buf, false);
                curlret =
                    curl_easy_setopt(h, CURLOPT_USERPWD,
                             creds_buf);
                if (curlret != CURLE_OK)
                    goto curl_fail;

                curlret = setCurlURL(h, g->urlcopy);
                if (curlret != CURLE_OK)
                    goto curl_fail;

                if (!post_request && (g->headrequest || presentInCache(g->urlcopy))) {
                    head_request = true;
                    curl_easy_setopt(h, CURLOPT_NOBODY, 1l);
                }
// This is unusual in that we're using the i_get structure again,
// so we need to reset some parts of it and not others.
                nzFree0(g->buffer);
// This 302 redirection could set content type = application/binary,
// which in turn sets state = 1, which is ignored since 302 takes precedence.
// So state might still be 1, set it back to 0.
                g->down_state = 0;
                g->code = 0;
                reset_header_state(g);
                ++redirect_count;
                still_fetching = true;
                debugPrint(2, "redirect %s", g->urlcopy);
            }
        }

        else if (g->code == 401 && !proceed_unauthenticated) {
            bool got_creds = false;

            /* only try realm on first try - prevents loop */
            if (stringEqual(creds_buf, ":"))
                got_creds =
                    getUserPassRealm(g->urlcopy, creds_buf,
                             g->auth_realm);
            if (!got_creds && g->foreground) {
                i_printf(MSG_AuthRequired, g->urlcopy,
                     g->auth_realm);
                nl();
                got_creds = read_credentials(creds_buf);
            }
            if (got_creds && g->foreground)
                addWebAuthorization(g->urlcopy, creds_buf,
                            false, g->auth_realm);
            if (got_creds) {
                curl_easy_setopt(h, CURLOPT_USERPWD, creds_buf);
                nzFree0(g->buffer);
                g->length = 0;
            } else {
/* User aborted the login process, try and at least get something. */
                proceed_unauthenticated = true;
            }
        } else {    /* not redirect, not 401 */
            if (head_request) {
                if (g->headrequest) {
                    nzFree0(g->buffer);
                    g->length = 0;
                    nzFree0(referrer);
                    curlret = CURLE_OK;
                    transfer_status = true;
                    break;
                }
                if (fetchCache
                    (g->urlcopy, g->etag, g->modtime, local2,
                     &cacheData, &cacheDataLen)) {
                    nzFree(g->buffer);
                    g->buffer = cacheData;
                    g->length = cacheDataLen;
                    still_fetching = false;
                    transfer_status = true;
                } else {
/* Back through the loop,
 * now doing GET rather than HEAD. */
                    curl_easy_setopt(h, CURLOPT_NOBODY, 0l);
                    head_request = false;
                    --redirect_count;
                }
            } else {
                if (g->code == 200 && g->cacheable &&
                    (g->modtime || g->etag) &&
                    g->down_state == 0)
                    storeCache(g->urlcopy, g->etag,
                           g->modtime, g->buffer,
                           (int)g->length);
                still_fetching = false;
                transfer_status = true;
            }
        }
    }

curl_fail:
    if (custom_headers)
        curl_slist_free_all(custom_headers);
    eb_curl_handle_cleanup(h);
    nzFree(postb);

    if (curlret != CURLE_OK) {
        ebcurl_setError(curlret, g->urlcopy, (g->foreground ? 0 : 1),
                g->error);
        nzFree(referrer);
        i_get_free(g, true);
        return false;
    }

    if (!transfer_status) {
        nzFree(referrer);
        i_get_free(g, true);
        return false;
    }

// 200 ok 201 created 202 accepted 203 response may have been changed in some way 204 no content nostack
// This is just printing the warning / error.
// code outside the "ok" range, and foreground or db3
    if ((g->code < 200 || g->code > 204 || g->code == 203) &&
         (g->foreground || debugLevel >= 3))
        i_printf(MSG_HTTPError,
             g->code, message_for_response_code(g->code));

// with lopping off post data, or encoding the url,
// it's easier to just assume the name has changed,
// even if there is no redirection.
    g->cfn = g->urlcopy;
    g->urlcopy = 0;

/* see if http header has set the filename */
    if (g->cdfn) {
        nzFree(g->cfn);
        g->cfn = g->cdfn;
        g->cdfn = NULL;
    }

    if (g->headers_p) {
        nzFree(*g->headers_p);
        *g->headers_p = g->headers;
// The string is your responsibility now.
        g->headers = 0;
    }

    i_get_free(g, false);
    g->referrer = referrer;
    return transfer_status;
}

static int tsn; // thread sequence number

static void httpConnectBack2Cb(struct i_get *g);
static void httpConnectBack3Cb(struct i_get *g);
bool httpConnectBack1(struct i_get *g0)
{
    struct i_get g = *g0;
    struct BG_JOB *job;
    bool rc;
    g.down_force = 1;
    g.down_state = 4;
    g.pg_ok = false;
// urlcopy will be recomputed on the next http call
    nzFree0(g.urlcopy);
// Other things we should clean up?
    g.tsn = ++tsn;
    debugPrint(3, "bg thread %d", tsn);
    i_puts(MSG_DownProgress);
// push job onto the list for tracking and display
    job = allocMem(sizeof(struct BG_JOB) + strlen(g.down_file));
    job->state = 4;
    strcpy(job->file, g.down_file);
    job->file2 = g.down_file2 - g.down_file;
// round file size up to the nearest chunk.
// This will come out 0 only if the true size is 0.
    job->fsize = ((g.hcl + (CHUNKSIZE - 1)) / CHUNKSIZE);
    addToListBack(&down_jobs, job);
    rc = httpConnect(&g);
    job->state = (rc ? 0 : -1);
    nzFree(g.cfn);
    nzFree(g.referrer);
    return rc;
}

void httpConnectBack2(Tag *t)
{
    struct i_get *g = allocMem(sizeof(struct i_get));
    memset(g, 0, sizeof(struct i_get));
    g->thisfile = t->f0->fileName;
    g->uriEncoded = true;
    g->url = t->href;
    g->down_force = 2;
    g->tsn = ++tsn;
    debugPrint(3, "jsbg thread %d", tsn);
// overload gotag to track the tag without needing a different signature
    g->gotag = t;
    t->get = g;
    httpConnect(g);
    g->cb = httpConnectBack2Cb;
}

static void httpConnectBack2Cb(struct i_get *g)
{
    Tag *t = g->gotag;
    bool rc = httpConnect(g);
    t->threadjoined = true;
    nzFree(g->cfn);
    nzFree(g->referrer);
    t->loadsuccess = rc;
    t->hcode = g->code;
    if (rc) {
// Rarely, a js file is not in utf8; convert it here, inside the thread.
        char *b = force_utf8(g->buffer, g->length);
        if (!b) b = g->buffer;
        else nzFree(g->buffer);
// don't know why t->value would be anything
        nzFree(t->value);
        if (
            t->action == TAG_LINK &&
            !cssCompatibleContent(g->content)
        ) nzFree0(b);
        t->value = b;
    }
}

void httpConnectBack3(Tag *t)
{
    struct i_get *g = allocMem(sizeof(struct i_get));
    memset(g, 0, sizeof(*g));
    g->thisfile = t->f0->fileName;
    g->uriEncoded = true;
    g->url = t->href;
    g->custom_h = t->custom_h;
    g->down_force = 2;
    g->tsn = ++tsn;
    debugPrint(3, "xhr thread %d", tsn);
    g->gotag = t;
    httpConnect(g);
    g->cb = httpConnectBack3Cb;
}

static void httpConnectBack3Cb(struct i_get *g)
{
    Tag *t = g->gotag;
    bool rc = httpConnect(g);
    char *outgoing_body = g->buffer, *outgoing_headers = NULL;
    t->threadjoined = true;
    g->headers_p = &outgoing_headers;
    t->loadsuccess = rc;
    t->hcode = g->code;
    if (rc) {
        char *a;
        int l;
// don't know why t->value would be anything
        nzFree(t->value);
        a = initString(&l);
        if (outgoing_headers == 0) outgoing_headers = emptyString;
        if (outgoing_body == 0) outgoing_body = emptyString;
        stringAndNum(&a, &l, rc);
        stringAndString(&a, &l, "\r\n\r\n");
        stringAndNum(&a, &l, g->code);
        stringAndString(&a, &l, "\r\n\r\n");
        stringAndString(&a, &l, g->cfn ? g->cfn : t->href);
        stringAndString(&a, &l, "\r\n\r\n");
        stringAndString(&a, &l, outgoing_headers);
        stringAndString(&a, &l, outgoing_body);
        while (l && isspaceByte(a[l - 1])) a[--l] = 0;
        t->value = a;
    }
    nzFree(g->referrer);
    nzFree(g->cfn);
    nzFree(outgoing_headers);
    nzFree(outgoing_body);
    nzFree0(t->custom_h);
}

// copy text over to the buffer but change < to &lt; etc,
// since this data will be browsed as if it were html.
static void prepHtmlString(struct i_get *g, const char *q)
{
	char c;
	if (!strpbrk(q, "<>&\"")) {	// no bad characters
		stringAndString8(&g->buffer, &g->length, q);
		return;
	}
	for (; (c = *q); ++q) {
		char *meta = 0;
		if (c == '<')
			meta = "&lt;";
		if (c == '>')
			meta = "&gt;";
		if (c == '&')
			meta = "&amp;";
		if (c == '"')
			meta = "&quot;";
		if (meta)
			stringAndString8(&g->buffer, &g->length, meta);
		else
			stringAndChar8(&g->buffer, &g->length, c);
	}
}

// like the above but with an end mark
static void prepHtmlFragment(struct i_get *g, const char *q, const char *end)
{
	char c;
	if (!strpbrk(q, "<>&\"")) {	// no bad characters
		stringAndBytes8(&g->buffer, &g->length, q, end - q);
		return;
	}
	for (; (c = *q) && q != end; ++q) {
		char *meta = 0;
		if (c == '<')
			meta = "&lt;";
		if (c == '>')
			meta = "&gt;";
		if (c == '&')
			meta = "&amp;";
		if (c == '"')
			meta = "&quot;";
		if (meta)
			stringAndString8(&g->buffer, &g->length, meta);
		else
			stringAndChar8(&g->buffer, &g->length, c);
	}
}

/* Format a line from an ftp directory. */
static void ftp_ls_line(struct i_get *g, char *line)
{
	int l = strlen(line);
	int j;
	if (l && line[l - 1] == '\r')
		line[--l] = 0;

/* blank line becomes paragraph break */
	if (!l || (memEqualCI(line, "total ", 6) && stringIsNum(line + 6))) {
		stringAndString8(&g->buffer, &g->length, "<P>\n");
		return;
	}
	stringAndString8(&g->buffer, &g->length, "<br>");

	for (j = 0; line[j]; ++j)
		if (!strchr("-rwxdlsS", line[j]))
			break;

	if (j == 10 && line[j] == ' ') {	/* long list */
		long long fsize;
		int nlinks;
		char user[42], group[42];
		char month[8];
		int day;
		char *q, *t = 0;
// this sscanf might not work if user or group name contains spaces
		sscanf(line + j, " %d %40s %40s %lld %3s %d",
		       &nlinks, user, group, &fsize, month + 1, &day);
		q = strchr(line, ':');
		if (q) {
			for (++q; isdigitByte(*q) || *q == ':'; ++q) ;
			while (*q == ' ')
				++q;
		} else {
/* old files won't have the time, but instead, they have the year. */
/* bad news for us; no good/easy way to glom onto this one. */
			month[0] = month[4] = ' ';
			month[5] = 0;
			q = strstr(line, month);
			if (q) {
				q += 8;
				while (*q == ' ')
					++q;
				while (isdigitByte(*q))
					++q;
				while (*q == ' ')
					++q;
			}
		}

		if (q && *q) {
			stringAndString8(&g->buffer, &g->length, "<A HREF=\"");
// Some cases are not managed here:
// if the file name contains % or nonascii or other chars that should be url escaped.
			if(line[0] == 'l') t = strstr(q, " -> ");
// This indicates symbolic link; we can't have the dereference in the href tag,
// nor do we need it in the description.
			if (t)
				prepHtmlFragment(g, q, t);
			else
				prepHtmlString(g, q);
			stringAndString8(&g->buffer, &g->length, "\">");
			if (t)
				prepHtmlFragment(g, q, t);
			else
				prepHtmlString(g, q);
			stringAndString8(&g->buffer, &g->length, "</A>");
			if (line[0] == 'd')
				stringAndChar8(&g->buffer, &g->length, '/');
			if (line[0] == 'l')
				stringAndChar8(&g->buffer, &g->length, '@');
			stringAndString8(&g->buffer, &g->length, ": ");
			stringAndString8(&g->buffer, &g->length, conciseSize(fsize));
			stringAndChar8(&g->buffer, &g->length, '\n');
			return;
		}
	}

	prepHtmlString(g, line);
	stringAndChar8(&g->buffer, &g->length, '\n');
}

/* ftp_listing: convert an FTP-style listing to html. */
/* Repeatedly calls ftp_ls_line to parse each line of the data. */
static void ftp_listing(struct i_get *g)
{
	char *s, *t;
	char *incomingData = g->buffer;
	int incomingLen = g->length;
	g->buffer = initString(&g->length);
	stringAndString8(&g->buffer, &g->length, "<html>\n<body>\n");

	if (!incomingLen) {
		stringAndMessage8(&g->buffer, &g->length, MSG_FTPEmptyDir);
	} else {

		s = incomingData;
		while (s < incomingData + incomingLen) {
			t = strchr(s, '\n');
			if (!t || t >= incomingData + incomingLen)
				break;	/* should never happen */
			*t = 0;
			ftp_ls_line(g, s);
			s = t + 1;
		}
	}

	stringAndString8(&g->buffer, &g->length, "</body></html>\n");
	nzFree(incomingData);
}

/* Format a line from a gopher directory. */
static void gopher_ls_line(struct i_get *g, char *line, const char *url_prot, const char *url_host)
{
	int port = 0;
	char first, *text, *pathname, *host, *s, *plus;
	int l = strlen(line);
	if (l && line[l - 1] == '\r')
		line[--l] = 0;

// first character is the type of line
	first = 'i';
	if (line[0])
		first = *line++;
// . alone ends the listing
	if (first == '.')
		return;

// cut into pieces by tabs.
	pathname = host = 0;
	text = line;
	s = strchr(line, '\t');
	if (s) {
		*s++ = 0;
		pathname = s;
		s = strchr(pathname, '\t');
		if (s) {
			*s++ = 0;
			host = s;
			s = strchr(host, '\t');
			if (s) {
				*s++ = 0;
				if (*s) {
					// Gopher+ servers add an extra \t+,
					// which we need to truncate
					plus = strchr(s, '\t');
					if (plus)
						*plus = 0;
					port = atoi(s);
				}
			}
		}
	}

	while (*text == ' ')
		++text;

// gopher is very much line oriented.
	stringAndString8(&g->buffer, &g->length, "<br>\n");

// i or 3 is informational, 3 being an error.
	if (first == 'i' || first == '3') {
		prepHtmlString(g, text);
		stringAndChar8(&g->buffer, &g->length, '\n');
		return;
	}
// everything else becomes hyperlink apart from item type 7 which becomes form
	if (host) {
		if (first != '7')
			stringAndString8(&g->buffer, &g->length, "<a href=\"");
		else
			stringAndString8(&g->buffer, &g->length,
					"<form action=\"");

		if (!strncmp(pathname, "URL:", 4)) {
// Full URL in path so use it unencoded
			prepHtmlString(g, pathname + 4);
			pathname = 0;
		} else {
// Just a path
			pathname = encodePostData(pathname, "./-_$");
                        if (stringEqualCI(url_host, host)) {
/* If we've a listing then whether or
 * not we're using TLS for this host it's working so stick with it. */
                                stringAndString8(&g->buffer, &g->length, url_prot);
                                stringAndString8(&g->buffer, &g->length, "://");
                        }
                        else
                                stringAndString8(&g->buffer, &g->length, "gopher://"); // default to plain gopher for compatibility
			stringAndString8(&g->buffer, &g->length, host);
			if (port && port != 70) {
				stringAndChar8(&g->buffer, &g->length, ':');
				stringAndNum8(&g->buffer, &g->length, port);
			}
// gopher requires us to inject the  "first" directive into the path. Wow.
			stringAndChar8(&g->buffer, &g->length, '/');
			stringAndChar8(&g->buffer, &g->length, first);
			prepHtmlString(g, pathname);
		}
		nzFree(pathname);
		stringAndString8(&g->buffer, &g->length, "\">");
	}

	s = strchr(text, '(');
	if (s && s == text)
		s = 0;
	if (s)
		*s = 0;

	prepHtmlString(g, text);
	if (host) {
		if (first == '7')
			stringAndString8(&g->buffer, &g->length,
					" <input type='text'> <input type='submit'></form>");
		else
			stringAndString8(&g->buffer, &g->length, "</a>");
	}
	if (s) {
		*s = '(';
		prepHtmlString(g, s);
	}
	stringAndChar8(&g->buffer, &g->length, '\n');
}

/* gopher_listing: convert a gopher-style listing to html. */
/* Repeatedly calls gopher_ls_line to parse each line of the data. */
static void gopher_listing(struct i_get *g)
{
	char *s, *t;
	char *incomingData = g->buffer;
	int incomingLen = g->length;
        char url_prot[MAXPROTLEN], url_host[MAXHOSTLEN];
        getProtHostURL(g->url, url_prot, url_host);
	g->buffer = initString(&g->length);
	stringAndString8(&g->buffer, &g->length, "<html>\n<body>\n");

	if (!incomingLen) {
		stringAndMessage8(&g->buffer, &g->length, MSG_GopherEmptyDir);
	} else {

		s = incomingData;
		while (s < incomingData + incomingLen) {
			t = strchr(s, '\n');
			if (!t || t >= incomingData + incomingLen)
				break;	/* should never happen */
			*t = 0;
			gopher_ls_line(g, s, url_prot, url_host);
			s = t + 1;
		}
	}

	stringAndString8(&g->buffer, &g->length, "</body></html>\n");
	nzFree(incomingData);
}

// action: 0 traditional set, 1 print, 2 print and exit
void ebcurl_setError(CURLcode curlret, const char *url, int action,
		     const char *curl_error)
{
	char prot[MAXPROTLEN], host[MAXHOSTLEN];
	void (*fn) (int, ...);

	if (!getProtHostURL(url, prot, host)) {
// this should never happen
		prot[0] = host[0] = 0;
	}

	fn = (action ? i_printf : setError);

	switch (curlret) {
	case CURLE_UNSUPPORTED_PROTOCOL:
		(*fn) (MSG_WebProtBad, prot, "curl");
		break;

	case CURLE_URL_MALFORMAT:
		(*fn) (MSG_BadURL, url);
		break;

	case CURLE_COULDNT_RESOLVE_HOST:
// our own secret domain for special cases
		if(strcmp(host, "abcxyz-012789-what.com"))
			(*fn) (MSG_IdentifyHost, host);
		break;

	case CURLE_REMOTE_ACCESS_DENIED:
		(*fn) (MSG_RemoteAccessDenied);
		break;

	case CURLE_TOO_MANY_REDIRECTS:
		(*fn) (MSG_RedirectMany);
		break;

	case CURLE_OPERATION_TIMEDOUT:
		(*fn) (MSG_Timeout);
		break;

	case CURLE_PEER_FAILED_VERIFICATION:
#if LIBCURL_VERSION_NUM < 0x073e00
	case CURLE_SSL_CACERT:
#endif
		(*fn) (MSG_NoCertify, host);
		break;

	case CURLE_GOT_NOTHING:
	case CURLE_RECV_ERROR:
		(*fn) (MSG_WebRead, curl_error);
		break;

	case CURLE_SEND_ERROR:
		(*fn) (MSG_CurlSendData);
		break;

	case CURLE_COULDNT_CONNECT:
		(*fn) (MSG_WebConnect, host);
		break;

	case CURLE_FTP_CANT_GET_HOST:
		(*fn) (MSG_FTPConnect);
		break;

	case CURLE_ABORTED_BY_CALLBACK:
#if 0
// this is printed by the callback function
		(*fn) (MSG_Interrupted);
#endif
		break;

/* These all look like session initiation failures. */
	case CURLE_FTP_WEIRD_SERVER_REPLY:
	case CURLE_FTP_WEIRD_PASS_REPLY:
	case CURLE_FTP_WEIRD_PASV_REPLY:
	case CURLE_FTP_WEIRD_227_FORMAT:
	case CURLE_FTP_COULDNT_SET_ASCII:
	case CURLE_FTP_COULDNT_SET_BINARY:
	case CURLE_FTP_PORT_FAILED:
		(*fn) (MSG_FTPSession);
		break;

	case CURLE_FTP_USER_PASSWORD_INCORRECT:
		(*fn) (MSG_LogPass);
		break;

	case CURLE_FTP_COULDNT_RETR_FILE:
		(*fn) (MSG_FTPTransfer);
		break;

	case CURLE_SSL_CONNECT_ERROR:
		(*fn) (MSG_SSLCurlError, curl_error);
		break;

	case CURLE_LOGIN_DENIED:
		(*fn) (MSG_LogPass);
		break;

	default:
		(*fn) (MSG_CurlCatchAll, curl_easy_strerror(curlret));
		break;
	}

	if (action)
		nl();
	if (action == 2)
		exit(2);
}

/* Like httpConnect, but for ftp */
static bool ftpConnect(struct i_get *g)
{
    char *creds_buf = g->creds;
    CURL *h; // the curl handle for ftp
    int protLength; /* length of "ftp://" */
    bool transfer_success = false;
    bool has_slash, is_scp;
    CURLcode curlret = CURLE_OK;
    const char *url = g->url;
    if (g->state == TRANSFER_STATE_COMPLETE) goto ftp_transferred;
    g->cb = ftpConnectCb;
    protLength = strchr(url, ':') - url + 3;
/* scp is somewhat unique among the protocols handled here */
    is_scp = memEqualCI(url, "scp", 3);

    h = http_curl_init(g);
    if (!h) goto ftp_transfer_fail;
    if (!netrc && stringEqual(creds_buf, ":") && memEqualCI(url, "ftp", 3)) {
        curlret = curl_easy_setopt(
            h, CURLOPT_USERPWD, "anonymous:ftp@example.com");
        if (curlret != CURLE_OK) goto ftp_transfer_fail;
    }

    urlSanitize(g, 0);

/* libcurl appends an implicit slash to URLs like "ftp://foo.com".
* Be explicit, so that edbrowse knows that we have a directory. */
    if (!strchr(g->urlcopy + protLength, '/'))
        strcpy(g->urlcopy + g->urlcopy_l++, "/");

    curlret = setCurlURL(h, g->urlcopy);
    if (curlret != CURLE_OK) goto ftp_transfer_fail;

    has_slash = g->urlcopy[g->urlcopy_l - 1] == '/';
/* don't download a directory listing, we want to see that */
/* Fetching a directory will fail in the special case of scp. */
    if (!g->down_force) g->down_state = (has_slash ? 0 : 1);
    g->down_length = 0;
    g->down_msg = MSG_FTPDownload;
    if (is_scp) g->down_msg = MSG_SCPDownload;

    if (!fetch_internet(g)) goto ftp_transfer_fail;

ftp_transferred:
    curlret = g->curl_code;
    if (g->down_state == 5) {
// user has directed a download of this file in the background.
// We spawn a thread to do this, then return, but g could go away
// before the child thread has a chance to read its contents.
        static struct i_get g0;
        nzFree0(g->buffer);
        g->length = 0;
        g0 = *g; // structure copy
        eb_curl_handle_cleanup(h);
        return httpConnectBack1(&g0);
    }

    if (g->down_state == 3 || g->down_state == -1) {
        i_get_free(g, true);
        eb_curl_handle_cleanup(h);
        return false;
    }

    if (g->down_state == 4) {
        bool r = true;
        if (curlret != CURLE_OK) {
            r = false;
            ebcurl_setError(curlret, g->urlcopy, 1, g->error);
        } else {
            i_printf(MSG_DownSuccess);
            printf(": %s\n", g->down_file2);
        }
        eb_curl_handle_cleanup(h);
        i_get_free(g, true);
        return r;
    }

    if (g->length >= CHUNKSIZE && showProgress == 'd')
        nl(); /* We printed dots, so terminate them with newline */

    if (g->down_state == 2) {
        close(g->down_fd);
        setError(MSG_DownSuccess);
        i_get_free(g, true);
        eb_curl_handle_cleanup(h);
        return false;
    }

/* Should we run this code on any error condition?
* The SSH error pops up under sftp. */
    if (
        curlret == CURLE_FTP_COULDNT_RETR_FILE ||
        curlret == CURLE_REMOTE_FILE_NOT_FOUND ||
        curlret == CURLE_SSH
    ) {
        if (has_slash || is_scp) transfer_success = false;
        else { // try appending a slash.
            strcpy(g->urlcopy + g->urlcopy_l++, "/");
            g->down_state = 0;
            cnzFree0(g->down_file);
            curlret = setCurlURL(h, g->urlcopy);
            if (curlret != CURLE_OK) goto ftp_transfer_fail;
            return fetch_internet(g);
        }
    } else {
        ftp_listing(g);
        transfer_success = true;
    }
    if (curlret == CURLE_OK) {
        if (has_slash) ftp_listing(g);
        transfer_success = true;
    } else transfer_success = false;

ftp_transfer_fail:
    eb_curl_handle_cleanup(h);
    if (!transfer_success) {
        if (curlret != CURLE_OK)
            ebcurl_setError(
                curlret,
                g->urlcopy,
                (g->foreground ? 0 : 1),
                g->error
            );
    }
    if (transfer_success && !stringEqual(url, g->urlcopy)) {
        g->cfn = g->urlcopy;
        g->urlcopy = 0;
    }

    i_get_free(g, !transfer_success);
    return transfer_success;
}

int ftpWrite(const char *url)
{
// It's a drag, but we can only upload from a file, not from memory.
	char *tempfile;
	static int idx = 0;
	bool saveChangeMode = cw->changeMode, transfer_success;
	struct i_get g0;
	CURL *h = 0;		// the curl handle for ftp
	CURLcode curlret = CURLE_OK;
	FILE *f = 0;

	if(url[strlen(url) - 1] == '/') {
		setError(MSG_NoDir0);
		return false;
	}

	setupEdbrowseTempDirectory();
	if (!ebUserDir) {
		setError(MSG_TempNone);
		return false;
	}
	++idx;
	createFormattedString(&tempfile, "%s/ftp%d-%d",
		     ebUserDir, getpid(), idx);
	if(!writeFile(tempfile, 0)) {
		unlink(tempfile), free(tempfile);
// keep fileSize as is, in case we wrote part of it
		return false;
	}

	memset(&g0, 0, sizeof(g0));
	g0.url = url;
	g0.headers = initString(&g0.headers_len);
	transfer_success = false;
	if(!(h = http_curl_init(&g0)))
		goto fail;

/*********************************************************************
example: https://curl.se/libcurl/c/ftpupload.html
This does a lot of things that I don't think we need to do.
On windows you need a callback read function, but edbrowse doesn't run on windows,
so I'm going to leave that one off.
Custom headers to upload to a different name, and then rename the local file.
We don't need to do that either.
*********************************************************************/

	f = fopen(tempfile, (cw->binMode ? "rbe" : "re"));
	if(!f) { // this should never happen
		setError(MSG_NoOpen, tempfile, strerror(errno));
		goto fail;
	}
	curl_easy_setopt(h, CURLOPT_UPLOAD, 1L);
	curl_easy_setopt(h, CURLOPT_URL, url);
	curl_easy_setopt(h, CURLOPT_READDATA, f);
	curl_easy_setopt(h, CURLOPT_INFILESIZE_LARGE, (curl_off_t)fileSize);
	curlret = curl_easy_perform(h);

fail:
	if (h) curl_easy_cleanup(h);
	if(f) fclose(f);
	if(curlret == CURLE_OK) transfer_success = true;
	if (transfer_success == false) {
		fileSize = -1, cw->changeMode = saveChangeMode;
			ebcurl_setError(curlret, url, 0, g0.error);
	}
	i_get_free(&g0, !transfer_success);
	unlink(tempfile), free(tempfile);
	return transfer_success;
}

/* Like httpConnect, but for gopher */
static bool gopherConnect(struct i_get *g)
{
    CURL *h; // the curl handle for gopher
    int protLength;		/* length of "gopher://" or "gophers://" */
    bool transfer_success = false;
    bool has_slash;
    char first = 0;
    char *s;
    CURLcode curlret = CURLE_OK;
    const char *url = g->url;

    protLength = strchr(url, ':') - url + 3;
    if (g->state == TRANSFER_STATE_INIT) {
        h = http_curl_init(g);
        if (!h) goto gopher_transfer_fail;
        g->cb = gopherConnectCb;
        urlSanitize(g, 0);

/* libcurl appends an implicit slash to URLs like "gopher://foo.com".
* Be explicit, so that edbrowse knows if we have a directory. */
        if (!strchr(g->urlcopy + protLength, '/'))
            strcpy(g->urlcopy + g->urlcopy_l, "/");
        curlret = setCurlURL(h, g->urlcopy);
        if (curlret != CURLE_OK) goto gopher_transfer_fail;
    }
    has_slash = g->urlcopy[strlen(g->urlcopy) - 1] == '/';
    s = strchr(g->urlcopy + protLength, '/');
    if (s) first = s[1];

// 0 is tricky because "05" and "09" can mean binary
// in doubt, treat as integer and skip leading 0s
    while (first == '0' && isdigitByte(s[2])) {
        s++;
        first = s[1];
    }

    if (first == '1' || first == '7')
        has_slash = true;
/* don't download a directory listing, we want to see that */
    if (g->state != TRANSFER_STATE_INIT) {
        g->down_state = (has_slash ? 0 : 1);
        g->down_length = 0;
        g->down_msg = MSG_GopherDownload;
// That's the default, let the leading character override
        if (strchr("017h", first))
            g->down_state = 0;

        if (g->down_force)
            g->down_state = 4;

        if (g->down_state == 5) {
// user has directed a download of this file in the background.
// We spawn a thread to do this, then return, but g could go away
// before the child thread has a chance to read its contents.
            static struct i_get g0;
            nzFree0(g->buffer);
            g->length = 0;
            g0 = *g; // structure copy
            eb_curl_handle_cleanup(h);
            return httpConnectBack1(&g0);
        }

        if (g->down_state == 3 || g->down_state == -1) {
            i_get_free(g, true);
            eb_curl_handle_cleanup(h);
            return false;
        }
        return fetch_internet(g);
    }
    eb_curl_handle_cleanup(g->h);
    curlret = g->curl_code;
    if (g->down_state == 4) {
        bool r = true;
        if (curlret != CURLE_OK) {
            r = false;
            ebcurl_setError(curlret, g->urlcopy, 1, g->error);
        } else {
            i_printf(MSG_DownSuccess);
            printf(": %s\n", g->down_file2);
        }

        i_get_free(g, true);
        return r;
    }

    if (g->length >= CHUNKSIZE && showProgress == 'd') nl(); // We printed dots, so terminate them with newline

    if (g->down_state == 2) {
        close(g->down_fd);
        setError(MSG_DownSuccess);
        i_get_free(g, true);
        return false;
    }

    if (curlret == CURLE_OK) {
        if (has_slash) gopher_listing(g);
        transfer_success = true;
    } else transfer_success = false;

gopher_transfer_fail:
    if (h) curl_easy_cleanup(h);
    if (!transfer_success) {
        if (curlret != CURLE_OK)
            ebcurl_setError(
                curlret,
                g->urlcopy,
                (g->foreground ? 0 : 1),
                g->error
            );
        i_get_free(g, true);
        return false;
    }

    if (!stringEqual(url, g->urlcopy))
        g->cfn = g->urlcopy;
    else nzFree(g->urlcopy);
    g->urlcopy = 0;

    if (first == '0') {
// it's a text file, neeed to undos.
// The curl callback function always makes sure there is an extra byte at the end.
        int i, j;
        g->buffer[g->length] = 0;
        for (i = j = 0; i < g->length; ++i) {
            if (g->buffer[i] == '\r' && g->buffer[i + 1] == '\n')
                continue;
            g->buffer[j++] = g->buffer[i];
        }
        g->buffer[j] = 0;
        g->length = j;
    }

    return true;
}

/*********************************************************************
Get a suggested download filename from the <a> tag.
The result is allocated, and cleaned up for security.
It's fair to ask whether the download protocol should call this function,
or whether it is more general - whether it should be called from readFile()
after httpConnect();
Also, we can't defer to javascript, because we're in a new window.
If js called setAttribute("download") I'm not sure what we do.
*********************************************************************/

static char *suggestedDownloadName(const Tag *t)
{
	char *e, *f;
	const char *e0;
	if(!t) return 0;
	e0 = attribVal(t, "download");
	if(e0 && *e0) e = cloneString(e0); else return 0;
	for(f = e; *f; ++f)
		if(*f == '/' || *f == '\\') *f = '_';
	return e;
}

static bool dataConnect(struct i_get *g)
{
	char *copy = cloneString(g->url);
	char *colon = strchr(copy, ':') + 1;
	char *comma = strchr(copy, ',');
	debugPrint(3, "data protocol");
	if(!comma) { // should never happen
		debugPrint(3, "data has no comma");
		nzFree(copy);
		g->code = 403;
		return false;
	}
	g->code = 200;
	*comma++ = 0;
	unpercentString(comma);
	if(comma - copy >= 8 && stringEqual(comma - 8, ";base64")) {
		debugPrint(3, "data:base64");
		char *end = comma + strlen(comma);
		if(base64Decode(comma, &end)) {
			debugPrint(3, "base64 error in data");
			nzFree(copy);
			return true;
		}
		g->length = end - comma;
		g->buffer = allocMem(g->length);
		memcpy(g->buffer, comma, g->length);
		comma[-8] = 0;
	} else {
		g->length = strlen(comma);
		g->buffer = cloneString(comma);
	}
	if(*colon) {
// pull the type out of the data if we can
		strncpy(g->content, colon, sizeof(g->content) - 1);
		caseShift(g->content, 'l');
		debugPrint(3, "content %s", g->content);
		g->charset = strchr(g->content, ';');
		if (g->charset)
			*(g->charset)++ = 0;
	}
	g->hcl = g->length;
	debugPrint(3, "content length %lld", g->hcl);
	nzFree(copy);
	g->cfn = suggestedDownloadName(g->gotag);
	if(!g->cfn) g->cfn = cloneString("data:");
	return true;
}

/* If the user has asked for locale-specific responses, then build an
 * appropriate Accept-Language: header. */
void setHTTPLanguage(const char *lang)
{
	int httpLanguage_l;
	char *s;

	nzFree0(httpLanguage);
	if (!lang)
		return;

	httpLanguage = initString(&httpLanguage_l);
	stringAndString(&httpLanguage, &httpLanguage_l, "Accept-Language: ");
	stringAndString(&httpLanguage, &httpLanguage_l, lang);

// Transliterate _ to -, some websites require this.
// en-us not en_us
	for (s = httpLanguage; *s; ++s)
		if (*s == '_')
			*s = '-';
}

/* Set the FD_CLOEXEC flag on a socket newly-created by libcurl.
 * Let's not leak libcurl's sockets to child processes created by the
 * ! (escape-to-shell) command.
 * This is a callback.  It returns 0 on success, 1 on failure, per the
 * libcurl docs.
 */
static int
my_curl_safeSocket(void *clientp, curl_socket_t socketfd, curlsocktype purpose)
{
        (void) purpose;
        (void) clientp;
	return fcntl(socketfd, F_SETFD, FD_CLOEXEC) == -1;
}

static CURL *http_curl_init(struct i_get *g)
{
    CURLcode curl_init_status = CURLE_OK;
    long curl_auth;
    CURL *h = curl_easy_init();
    if (h == NULL) goto libcurl_init_fail;
    g->h = h;
// so transferPoll() can find the appropriate i_get structure
    curl_easy_setopt(h, CURLOPT_PRIVATE, g);
    curl_init_status = curl_easy_setopt(h, CURLOPT_SHARE, global_share_handle);
    if (curl_init_status != CURLE_OK) goto libcurl_init_fail;
    curl_init_status = curl_easy_setopt(h, CURLOPT_COOKIEFILE, "");
    if (curl_init_status != CURLE_OK) goto libcurl_init_fail;
    curl_netrc(h);
// Lots of these setopt calls shouldn't fail.  They just diddle a struct.
    curl_easy_setopt(h, CURLOPT_SOCKOPTFUNCTION, my_curl_safeSocket);
    curl_easy_setopt(h, CURLOPT_WRITEFUNCTION, eb_curl_callback);
    curl_easy_setopt(h, CURLOPT_WRITEDATA, g);
    curl_easy_setopt(h, CURLOPT_HEADERFUNCTION, curl_header_callback);
    curl_easy_setopt(h, CURLOPT_HEADERDATA, g);
    if (debugLevel >= 4) curl_easy_setopt(h, CURLOPT_VERBOSE, 1l);
    curl_easy_setopt(h, CURLOPT_DEBUGFUNCTION, ebcurl_debug_handler);
    curl_easy_setopt(h, CURLOPT_DEBUGDATA, g);
    curl_easy_setopt(h, CURLOPT_NOPROGRESS, 0l);
    curl_easy_setopt(h, CURLOPT_XFERINFOFUNCTION, curl_progress);
    curl_easy_setopt(h, CURLOPT_PROGRESSDATA, g);
    if (pubKey) curl_easy_setopt(h, CURLOPT_SSH_PUBLIC_KEYFILE, pubKey);
    curl_easy_setopt(h, CURLOPT_BUFFERSIZE, CHUNKSIZE);
    curl_easy_setopt(h, CURLOPT_CONNECTTIMEOUT, webTimeout);
    curl_easy_setopt(h, CURLOPT_USERAGENT, currentAgent);
    curl_easy_setopt(h, CURLOPT_SSLVERSION, (long)CURL_SSLVERSION_DEFAULT);
/* We're doing this manually for now.
    curl_easy_setopt(h, CURLOPT_FOLLOWLOCATION, allowRedirection);
*/
    curl_easy_setopt(h, CURLOPT_AUTOREFERER, (long)sendReferrer);
// Keep the reply of a proxy to CONNECT away from the header callback.
// It does not describe the document either, and the proxy is not the
// site. libcurl offers this since 7.54.0.
#if LIBCURL_VERSION_NUM >= 0x073600
    curl_easy_setopt(h, CURLOPT_SUPPRESS_CONNECT_HEADERS, 1l);
#endif
    if (ftpActive) curl_easy_setopt(h, CURLOPT_FTPPORT, "-");
    else curl_easy_setopt(h, CURLOPT_FTPPORT, NULL);
/* See "man curl_easy_setopt.3" for info on CURLOPT_FTPPORT.  Supplying
* "-" makes libcurl select the best IP address for active ftp. */
/*
* tell libcurl to pick the strongest method from basic, digest and ntlm authentication
* don't use any auth method by default as it will prefer Negotiate to NTLM,
* and it looks like in most cases microsoft IIS says it supports both and libcurl
* doesn't fall back to NTLM when it discovers that Negotiate isn't set up on a system
*/
    curl_auth = CURLAUTH_BASIC | CURLAUTH_DIGEST | CURLAUTH_NTLM;
    if (curlAuthNegotiate)
#ifdef CURLAUTH_NEGOTIATE
        curl_auth |= CURLAUTH_NEGOTIATE;
#else
        curl_auth |= CURLAUTH_GSSNEGOTIATE;	/* libcurl < 7.38 */
#endif
    curl_easy_setopt(h, CURLOPT_HTTPAUTH, curl_auth);

// If you run into DH key too small, set SECLEVEL = 1.
// However, this only works for openssl.
// Without this line, you are at the whim of /etc/ssl/openssl.cnf, which might
// set a smaller key size, which most servers don't care about, but some do.
    if (curlCiphers) curl_easy_setopt(h, CURLOPT_SSL_CIPHER_LIST, curlCiphers);
    if (curlIPV == 4) curl_easy_setopt(h, CURLOPT_IPRESOLVE, CURL_IPRESOLVE_V4);
    if (curlIPV == 6) curl_easy_setopt(h, CURLOPT_IPRESOLVE, CURL_IPRESOLVE_V6);

/* The next few setopt calls could allocate or perform file I/O. */
    g->error[0] = '\0';
    curl_init_status = curl_easy_setopt(h, CURLOPT_ERRORBUFFER, g->error);
    if (curl_init_status != CURLE_OK) goto libcurl_init_fail;
    curl_init_status = curl_easy_setopt(h, CURLOPT_ENCODING, "");
    if (curl_init_status != CURLE_OK) goto libcurl_init_fail;

    return h;

libcurl_init_fail:
    i_printf(MSG_LibcurlNoInit);
    if (h) curl_easy_cleanup(h);
    return 0;
}

void curl_netrc(CURL *h)
{
	if(!netrc) return;
	const char *n = getenv("NETRC");
	if(n && *n)
		curl_easy_setopt(h, CURLOPT_NETRC_FILE, n);
	curl_easy_setopt(h, CURLOPT_NETRC, CURL_NETRC_OPTIONAL);
}

/*
 * There's no easy way to get at the server's response message from libcurl.
 * So here are some tables and a function for translating response codes to
 * messages.
*/

static const char *response_codes_1xx[] = {
	"Continue",
	"Switching Protocols"
};

static const char *response_codes_2xx[] = {
	"OK",
	"Created", "Accepted",
	"Non-Authoritative Information",
	"No Content",
	"Reset Content",
	"Partial Content"
};

static const char *response_codes_3xx[] = {
	"Multiple Choices",
	"Moved Permanently",
	"Found",
	"See Other",
	"Not Modified",
	"Use Proxy",
	"(Unused)",
	"Temporary Redirect"
};

static const char *response_codes_4xx[] = {
	"Bad Request",
	"Unauthorized",
	"Payment Required",
	"Forbidden",
	"Not Found",
	"Method Not Allowed",
	"Not Acceptable",
	"Proxy Authentication Required",
	"Request Timeout",
	"Conflict",
	"Gone",
	"Length Required",
	"Precondition Failed",
	"Request Entity Too Large",
	"Request-URI Too Long",
	"Unsupported Media Type",
	"Requested Range Not Satisfiable",
	"Expectation Failed"
};

static const char *response_codes_5xx[] = {
	"Internal Server Error",
	"Not Implemented",
	"Bad Gateway",
	"Service Unavailable",
	"Gateway Timeout",
	"HTTP Version Not Supported"
};

static const char *unknown_http_response =
    "Unknown response when accessing webpage.";

static int max_codes[] = {
	0,
	sizeof(response_codes_1xx) / sizeof(char *),
	sizeof(response_codes_2xx) / sizeof(char *),
	sizeof(response_codes_3xx) / sizeof(char *),
	sizeof(response_codes_4xx) / sizeof(char *),
	sizeof(response_codes_5xx) / sizeof(char *)
};

static const char **responses[] = {
	NULL, response_codes_1xx, response_codes_2xx, response_codes_3xx,
	response_codes_4xx, response_codes_5xx
};

static const char *message_for_response_code(int code)
{
	const char *message = NULL;
	if (code < 100 || code > 599)
		message = unknown_http_response;
	else {
		int primary = code / 100;	/* Yields int in interval [1,6] */
		int subcode = code % 100;
		if (subcode >= max_codes[primary])
			message = unknown_http_response;
		else
			message = responses[primary][subcode];
	}
	return message;
}

/*
 * Function: prompt_and_read
 * Arguments:
  ** prompt: prompt that user should see.
  ** buffer: buffer into which the data should be stored.
  ** max_length: maximum allowable length of input.
  ** error_msg: message to display if input exceeds maximum length.
  ** hide_echo: whether to disable terminal echo (sensitive input)
 * Note: prompt and error_message should be message constants from messages.h.
 * Return value: none.  buffer contains input on return. */

/* We need to read two things from the user while authenticating: a username
 * and a password.  Here, the task of prompting and reading is encapsulated
 * in a function, and we call that function twice.
 * After the call, the buffer contains the user's input, without a newline.
 * The return value is the length of the string in buffer. */
int
prompt_and_read(int prompt, char *buffer, int buffer_length, int error_message,
		bool hide_echo)
{
	bool reading = true;
	int n = 0;

	while (reading) {
		char *s;
		if (hide_echo)
			ttySetEcho(false);
		i_printf(prompt);
		fflush(stdout);
		s = fgets(buffer, buffer_length, stdin);
		if (hide_echo)
			ttySetEcho(true);
		if (!s)
			ebClose(0);
		n = strlen(buffer);
		if (n && buffer[n - 1] == '\n')
			buffer[--n] = '\0';	/* replace newline with NUL */
		if (n >= (MAXUSERPASS - 1)) {
			i_printf(error_message, MAXUSERPASS - 2);
			nl();
		} else
			reading = false;
	}
	return n;
}

/*
 * Function: read_credentials
 * Arguments:
 ** buffer: buffer in which to place username and password.
 * Return value: true if credentials were read, false otherwise.

* Behavior: read a username and password from the user.  Store them in
 * the buffer, separated by a colon.
 * This function returns false in two situations.
 * 1. The program is not being run interactively.  The error message is
 * set to indicate this.
 * 2. The user aborted the login process by typing x"x".
 * Again, the error message reflects this condition.
*/

static bool read_credentials(char *buffer)
{
	int input_length = 0;
	bool got_creds = false;

	if (!isInteractive)
		setError(MSG_Authorize2);
	else {
		i_puts(MSG_WebAuthorize);
		input_length =
		    prompt_and_read(MSG_UserName, buffer, MAXUSERPASS,
				    MSG_UserNameLong, false);
		if (!stringEqual(buffer, "x")) {
			char *password_ptr = buffer + input_length + 1;
			prompt_and_read(MSG_Password, password_ptr, MAXUSERPASS,
					MSG_PasswordLong, true);
			if (!stringEqual(password_ptr, "x")) {
				got_creds = true;
				*(password_ptr - 1) = ':';	/* separate user and password with colon. */
			}
		}

		if (!got_creds)
			setError(MSG_LoginAbort);
	}

	return got_creds;
}

/* Callback used by libcurl.
 * Gather the http headers of the final reply into one long string. */
static size_t
curl_header_callback(char *header_line, size_t size, size_t nmemb,
		     void *data)
{
        struct i_get *g = data;
	const struct MIMETYPE *mt = 0;
	size_t bytes_in_line = size * nmemb;

// A status line starts a new reply. Discard the headers of the previous one,
// such as the answer of a proxy to CONNECT, see reset_header_state().
// Do this on every status line, not only when headers are pending:
// after a 401, the retry starts with an empty string but stale fields.
	if (g->is_http && bytes_in_line >= 5 &&
	    !memcmp(header_line, "HTTP/", 5)) {
		if (g->headers_len)
			debugPrint(4, "new header block");
		reset_header_state(g);
		g->interim = interim_status(header_line, bytes_in_line);
	}

// Skip an informational reply altogether, such as 103 Early Hints.
// Its headers do not describe the document. Without this, a content type
// in such a reply could start a plugin or offer a download.
	if (g->interim)
		return bytes_in_line;

	stringAndBytes(&g->headers, &g->headers_len,
		       header_line, bytes_in_line);

	scan_http_headers(g, true);

// a from-the-web mime type causes a download interrupt
	if(g->cf) mt = g->cf->mt;
	if (g->pg_ok && mt && !(mt->down_url | mt->from_file) &&
	    !(mt->outtype && g->playonly)) {
		g->down_state = 6;
		return -1;
	}

	if (g->down_ok && g->down_state == 0 &&
	    !(mt && g->pg_ok && mt->down_url && !mt->from_file) &&
// text/whatever can go into the buffer
	    ((strlen(g->content) > 4 && !memEqualCI(g->content, "text/", 5) &&
// whatever+xml can go into the buffer
	    !memEqualCI(g->content + strlen(g->content) - 4, "+xml", 4)) ||
// Always offer a download if it's a large amount of data
		g->hcl > 100000000)) {
		g->down_state = 1;
		g->down_msg = MSG_Down;
		debugPrint(3, "potential download based on type %s length %lld",
		   g->content, g->hcl);
	}

	return bytes_in_line;
}

/* Print text, discarding the unnecessary carriage return character. */
static void
prettify_network_text(const char *text, size_t size, FILE * destination)
{
	size_t i;
	for (i = 0; i < size; i++) {
		if (text[i] != '\r')
			fputc(text[i], destination);
	}
}

static void
prettify_network_data(const char *s, size_t size, FILE * destination)
{
	size_t i;
	if(size > 4000) {
		printf("length %zu\n", size);
		return;
	}

// if it happens to be ascii then roll with that.
	for(i = 0; i < size; ++i)
		if((signed char)s[i] <= 0)
			goto nonascii;
	prettify_network_text(s, size, destination);
	if(size && s[size - 1] != '\n')
	fprintf(destination, "\n");
	return;

nonascii:
	for(i = 0; i < size; ++i)
		fprintf(destination, "%02x", (uchar)s[i]);
	fprintf(destination, "\n");
}

/* Print incoming and outgoing headers.
 * Incoming headers are prefixed with curl<, and outgoing headers are
 * prefixed with curl> 
 * We may support more of the curl_infotype values soon. */

int
ebcurl_debug_handler(CURL * handle, curl_infotype info_desc, char *data,
		     size_t size, void *client)
{
	FILE *f = debugFile ? debugFile : stdout;
// We need to explicitly cast as apparently curl wants to pass us a void type pointer these days
        struct i_get *g = (struct i_get *) client;

        (void) handle;
// There's a special case where this function is used
// by the imap client to see if the server is move capable.
// Unfortunately this check runns all the while we are at db4, even for http etc,
// but how often are we at db4?
	if (info_desc == CURLINFO_HEADER_IN &&
	    size > 17 && !strncmp(data, "* CAPABILITY IMAP", 17)) {
		char *s;
// data may not be null terminated; can't use strstr
		for (s = data; s < data + size - 6; ++s)
			if (!strncmp(s, " MOVE", 5) && isspaceByte(s[5])) {
				g->move_capable = true;
				break;
			}
	}

	if (info_desc == CURLINFO_HEADER_IN &&
	    size > 12 && !strncmp(data + 1, "002 NO ", 7)) {
		const char *s = data + 8;
		const char *t = data + size;
		while(isspaceByte(t[-1])) --t;
		char *v = pullString(s, t - s);
		puts(v);
		nzFree(v);
	}

	if (debugLevel < 4)
		return 0;

// incoming headers seem to come in several small bursts.
	if (info_desc == CURLINFO_HEADER_OUT) {
		fprintf(f, "curl>\n");
		prettify_network_text(data, size, f);
	} else if (info_desc == CURLINFO_HEADER_IN) {
		if (!g->last_curlin)
			fprintf(f, "curl<\n");
		prettify_network_text(data, size, f);
	} else if (info_desc == CURLINFO_DATA_OUT) {
			fprintf(f, "curl+\n");
		prettify_network_data(data, size, f);
	}

	if (info_desc == CURLINFO_HEADER_IN)
		g->last_curlin = true;
	else if (info_desc)
		g->last_curlin = false;

	return 0;
}

// At this point, down_state = 1
// Only runs from the foreground thread, does not have to be threadsafe.
static void setup_download(struct i_get *g)
{
	const char *filepart;
	const char *answer;
	char *fp2 = 0, *s;
	bool preset = false;

// did we preset a filename?
	if((answer = down_prefile)) {
		preset = true;
		if(stringEqual(answer, "%")) goto default_filename;
		goto got_answer;
	}

/* if not run from a terminal then just return. */
	if (!isInteractive) {
		g->down_state = 0;
		return;
	}

default_filename:
	if (g->cdfn)
		filepart = g->cdfn;
	else
		filepart = getFileURL(g->urlcopy, true);
	fp2 = cloneString(filepart);
	unpercentHost(fp2);
// transliterate to get rid of /
	for (s = fp2; *s; ++s)
		if (*s == '/' || *s == '\\')
			*s = '_';
	if(preset) { answer = fp2; goto got_answer; }

top:
	answer = getFileName(g->down_msg, fp2, false, true, g->hcl);
got_answer:
/* space for a filename means read into memory */
	if (stringEqual(answer, " ")) {
		g->down_state = 0;	// in memory download
		nzFree(fp2), nzFree0(down_prefile);
		return;
	}

	if (stringEqual(answer, "x") || stringEqual(answer, "X")) {
		g->down_state = -1;
		setError(MSG_DownAbort);
		nzFree(fp2), nzFree0(down_prefile);
		return;
	}

	if (!envFileDown(answer, &answer)) {
		if(!preset) {
			showError();
			goto top;
		}
		nzFree(fp2), nzFree0(down_prefile);
		g->down_state = -1;
		return;
	}

	g->down_fd = creat(answer, MODE_rw);
	if (g->down_fd < 0) {
		if(!preset) {
			i_printf(MSG_NoCreate2, answer, strerror(errno));
			nl();
			goto top;
		}
		setError(MSG_NoCreate2, answer, strerror(errno));
		nzFree(fp2), nzFree0(down_prefile);
		g->down_state = -1;
		return;
	}

	nzFree(fp2);

// we will free down_file, but not down_file2
	g->down_file = g->down_file2 = cloneString(answer);
	if (downDir) {
		int l = strlen(downDir);
		if (!strncmp(g->down_file2, downDir, l)) {
			g->down_file2 += l;
			if (g->down_file2[0] == '/')
				++g->down_file2;
		}
	}

	g->down_state = (down_bg ? 5 : 2);
	nzFree0(down_prefile);
}

/* show background jobs and return the number of jobs pending */
/* if iponly is true then just show in progress */
int bg_jobs(bool iponly)
{
	bool present = false, part;
	int numback = 0;
	struct BG_JOB *j;

/* three passes */
/* in progress */
	part = false;
	foreach(j, down_jobs) {
		if (j->state != 4)
			continue;
		++numback;
		if (!part) {
			i_printf(MSG_InProgress);
			puts(" {");
			part = present = true;
		}
		printf("%s", j->file + j->file2);
		if (j->fsize)
			printf(" %d/%zu",
			       (int)(fileSizeByName(j->file) / CHUNKSIZE),
			       j->fsize);
		nl();
	}
	if (part)
		puts("}");

	if (iponly)
		return numback;

/* complete */
	part = false;
	foreach(j, down_jobs) {
		if (j->state != 0)
			continue;
		if (!part) {
			i_printf(MSG_Complete);
			puts(" {");
			part = present = true;
		}
		puts(j->file + j->file2);
	}
	if (part)
		puts("}");

/* failed */
	part = false;
	foreach(j, down_jobs) {
		if (j->state != -1)
			continue;
		if (!part) {
			i_printf(MSG_Failed);
			puts(" {");
			part = present = true;
		}
		puts(j->file + j->file2);
	}
	if (part)
		puts("}");

	if (!present)
		i_puts(MSG_Empty);

	return numback;
}

CURLcode setCurlURL(CURL * h, const char *url)
{
	unsigned long verify = mustVerifyHost(url);
	const char *proxy = findProxyForURL(url);
	const char *agent = findAgentForURL(url);
/* A null proxy leaves CURLOPT_PROXY at its default, and curl consults
 * http_proxy, https_proxy, all_proxy and no_proxy in the environment,
 * as curl the program does. The empty string, which is what the direct
 * keyword gives us, tells curl to use no proxy at all, overriding
 * those variables. We must set it either way, because handles are
 * reused across urls, and null is what resets a previous proxy. */
	if (!proxy)
		debugPrint(4, "proxy from the environment, if set");
	else
		debugPrint(4, "proxy %s", *proxy ? proxy : "direct");
	curl_easy_setopt(h, CURLOPT_PROXY, proxy);
	if (agent) {
		debugPrint(4, "agent %s", agent);
		curl_easy_setopt(h, CURLOPT_USERAGENT, agent);
	}
	curl_easy_setopt(h, CURLOPT_SSL_VERIFYPEER, verify);
	curl_easy_setopt(h, CURLOPT_SSL_VERIFYHOST, (long) (verify ? 2 : 0));
// certificate file is per handle, not global, so must be set here.
// cookie file is however on the global handle, go figure.
	if (sslCerts)
		curl_easy_setopt(h, CURLOPT_CAINFO, sslCerts);
	return curl_easy_setopt(h, CURLOPT_URL, url);
}

static void details_radio(Tag *p, const char *name, const Tag *t)
{
    Tag *c;
    if(p->action == TAG_DET && !p->contracted &&
      stringEqual(name, attribVal(p, "name")) && p != t)
        p->contracted = true;
    if(p->action == TAG_FRAME) return;
    for(c = p->firstchild; c; c = c->sibling)
        details_radio(c, name, t);
}

/*********************************************************************
I'm putting the frame expand stuff here cause there really isn't a good place
to put it, and it sort of goes with http access.
frameExpand(expand, start, end)
Pass a range of lines; you can expand all the frames in one go.
Return false if there is a problem fetching a web page,
or if none of the lines are frames.
If first argument expand is false then we are contracting.
Call either frameExpandLine or frameContractLine on each line in the range.
frameExpandLine takes a line number or a tag, not both.
One or the other will be 0.
If a line number, it comes from a user command, you asked to expand the frame.
If the tag is not null, it is from a getter,
javascript is trying to access objects within that frame,
and now we need to expand it on demand.
crossOrigin() checks for a violation, wherein an evil website tries
to bring your bank or paypal or something valuable in as a frame, then dip into
its objects to read your password or other critical data.
Return true if it's ok to procede, however,
I may put an Origin: header on the tag if such is needed.
I don't know the actual criteria, I'm just guessing. I'm starting with:
https://en.wikipedia.org/wiki/Cross-origin_resource_sharing
*********************************************************************/

static bool crossOrigin(Tag *t, const char *url2)
{
	const char *url1 = t->f0->hbase;
	bool u1, u2;
	const char *host1, *host2;
	const char *prot2;

// If the bottom url is empty then it is a blank frame, which is fine,
// or it was some javascript code, which has been moved to another
// variable, and that's fine.
	if(!url2)
		return true;

// If the top url is null then it is a local file with no filename,
// so unlikely that I'm not gonna worry about it, or it's a blank frame.
// A blank frame pulling in internet frames below it?
// I don't know what to make of that, so I don't trust it.
	if(!url1) {
		debugPrint(3, "crossorigin violation: blank over internet");
		return false;
	}

	u1 = isURL(url1);
	u2 = isURL(url2);
// if the top is a local file, not a url, then you are starting with a base html
// file on your home computer. You are responsible for this file.
// You can reference other local files or urls as frames.
	if(!u1)
		return true;

// I don't know how the top could be a url and the bottom a local file.
// The bottom would be resolved against the top, so an attacker
// who built a wnasty website on example.com, and then tried to access
// your .ssh/id_rsa file through a frame would actually get
// example.com/.ssh/id_rsa.
// That's just another file on example.com.
// Be that as it may, the result of such an attack would be so hideous,
// that I'll guard against it here.
	if(!u2) {
		debugPrint(3, "crossorigin violation: internet over local");
		return false;
	}

// the data protocol is always ok
	prot2 = getProtURL(url2);
	if(stringEqual(prot2, "data")) return true;

// they are both urls, compare the domains.
// Neither of them should come out null, but I'll check for that.
	if(!(host1 = getHostURL(url1))) {
		debugPrint(3, "crossorigin: top %s unrecognized domain", url1);
		return false;
	}
	host1 = cloneString(host1);
	if(!(host2 = getHostURL(url2))) {
		debugPrint(3, "crossorigin: bottom %s unrecognized domain", url2);
		cnzFree(host1);
		return false;
	}

// Compare the two domains. I'm using a routine from the cookie
// world, assuming the criteria are the same.
	if(!isInDomain(host1, host2)) {
		char *orig_head;
		debugPrint(3, "crossorigin attempt: %s over %s", host1, host2);
// We need to send origin as an http header.
// Should it be the domain, or the entire url?
// The wiki simple minimal example includes the protocol, so I'll go with url.
		cnzFree(host1);
		orig_head = allocMem(strlen(url1) + 10);
		sprintf(orig_head, "Origin: %s\n", url1);
		t->custom_h = orig_head;
		return true;
	}

	cnzFree(host1);
	return true;
}

static int frameContractLine(int ln);

bool frameExpand(bool expand, int ln1, int ln2)
{
	int ln;			/* line number */
	int problem = 0, p;
	bool something_worked = false;

	for (ln = ln1; ln <= ln2; ++ln) {
		if (expand)
			p = frameExpandLine(ln, NULL);
		else
			p = frameContractLine(ln);
		if (p > problem)
			problem = p;
		if (p == 0)
			something_worked = true;
	}

	if (something_worked && problem < 3)
		problem = 0;
	if (problem == 1)
		setError(expand ? MSG_NoFrame1 : MSG_NoFrame2);
	if (problem == 2)
		setError(MSG_FrameNoURL);
	return (problem == 0);
}

/* Problems: 0, frame expanded successfully.
 1 line is not a frame.
 2 frame doesn't have a valid url.
 3 Problem fetching the rul or rendering the page.  */
int frameExpandLine(int ln, Tag *t)
{
    pst line;
    int tagno;
    const char *s, *jssrc = 0;
    char *a;
    Frame *save_cf, *last_f;
    bool fromget = !ln;
    Tag *cdt; // contentDocument tag

    if(!t) {
        line = fetchLine(ln, -1);
        s = stringInBufLine((char *)line, "Details ");
        if(!s) s = stringInBufLine((char *)line, "Frame ");
        if (!s) return 1;
        if ((s = charInBufLine(s, InternalCodeChar)) == NULL)
            return 2;
        tagno = strtol(s + 1, (char **)&s, 10);
        if (tagno < 0 || tagno >= cw->numTags || *s != '{')
            return 2;
        t = tagList[tagno];
    }

    if (t->action == TAG_DET) {
        if(t->contracted) {
            t->contracted = false;
            if(t->jslink && allowJS) {
                set_property_bool_t(t, "open", true);
            } else {
// Oops, we have to perform the radio button function here in html
                const char *name = attribVal(t, "name");
                Tag *p = t->parent;
                if(name && *name) {
                    while(p) {
                        if(p->action == TAG_BODY) {
                            details_radio(p, name, t);
                            break;
                        }
                        if(p->action == TAG_FRAME) break;
                        p = p->parent;
                    }
                }
            }
        }
        return 0;
    }

    if (t->action != TAG_FRAME) return 1;

// the easy case is if it's already been expanded before, we just unhide it.
    if (t->f1) {
// If js is accessing objects in this frame, that doesn't mean we unhide it.
        if (!fromget)
            t->contracted = false;
        return 0;
    }

// maybe we tried to expand it and it failed
    if(t->expf)
        return 0;
    t->expf = true;

// Check with js first, in case it changed.
    if ((a = get_property_url_t(t, false)) && *a) {
        nzFree(t->href);
        t->href = a;
    }
    s = t->href;
    if(s && !*s)
        s = 0;
    // we check for about:blank in the html, but frames can be
// created by js.
    if(stringEqual(s, "about:blank")) {
        nzFree(t->href);
        s = t->href = 0;
    }

// javascript in the src, what is this for?
    if (s && !strncmp(s, "javascript:", 11)) {
        jssrc = s;
        s = 0;
    }

    if (!s) {
// No source. If this is your request then return an error.
// But if we're dipping into the objects then it needs to expand
// into a separate window, a separate js space, with an empty body.
        if (!fromget && !jssrc)
            return 2;
// After expansion we need to be able to expand it,
// because there's something there, well maybe.
        t->href = cloneString("#");
// jssrc is the old javascript href and now we are responsible for it
    }

    save_cf = cf = t->f0;

/* have to push a new frame before we read the web page */
    for (last_f = &(cw->f0); last_f->next; last_f = last_f->next) ;
    last_f->next = cf = allocZeroMem(sizeof(Frame));
    cf->owner = cw;
    cf->frametag = t;
    cf->gsn = ++gfsn;
    debugPrint(2, "fetch frame %s",
           (s ? (strncmp(s, "data:", 5) ? s : "data:") : (jssrc ? "javascript" : "empty")));

    if (s) {
        bool rc = false;
        if(crossOrigin(t, s))
            rc = readFileArgv(s, (fromget ? 2 : 1), t->custom_h);
        if (!rc) {
/* serverData was never set, or was freed do to some other error. */
// We just need to pop the frame and return.
            fileSize = -1; // don't print 0
            nzFree(cf->fileName);
            free(cf);
            last_f->next = 0;
            cf = save_cf;
            return 0;
        }

       /*********************************************************************
readFile could return success and yet serverData is null.
This happens if httpConnect did something other than fetching data,
like playing a stream. Does that happen, even in a frame?
It can, if the frame is a youtube video, which is not unusual at all.
So check for serverData null here. Once again we pop the frame.
*********************************************************************/

        if (serverData == NULL) {
            nzFree(cf->fileName);
            free(cf);
            last_f->next = 0;
            cf = save_cf;
            fileSize = -1;
            return 0;
        }
    } else {
        serverData = cloneString("<head></head><body></body>");
        serverDataLen = strlen(serverData);
    }

    if (changeFileName) {
        nzFree(cf->fileName);
        cf->fileName = changeFileName;
        cf->uriEncoded = true;
        changeFileName = 0;
    } else {
        cf->fileName = cloneString(s);
    }

/* don't print the size of what we just fetched */
    fileSize = -1;

/* If we got some data it has to be html.
 * I should check for that, something like htmlTest(),
 * but I'm too lazy to do that right now, so I'll just assume it's good.
 * Also, we have verified content-type = text/html, so that's pretty good. */

    cf->hbase = cloneString(cf->fileName);
    prepareForBrowse(serverData, serverDataLen);
    if (javaOK(cf->fileName))
        createJSContext(cf);
    nzFree0(newlocation);

    cdt = newTag(cf, "Document");
    cdt->parent = t, t->firstchild = cdt;
    cdt->attributes = allocZeroMem(sizeof(char*));
    cdt->atvals = allocZeroMem(sizeof(char*));
    debugPrint(3, "parse html from frame");
    const int startpos = htmlScanner(serverData, cdt, 0);
    nzFree0(serverData); // don't need it any more
    prerender(startpos);

/*********************************************************************
At this point cdt->step is 1; the html tree is built, but not decorated.
cdt doesn't have or need an object; it's a place holder.
*********************************************************************/
    cdt->step = 2;

    if (cf->jslink) {
        decorate(startpos, 0);
        set_basehref(cf->hbase);
        if(!cf->xmlMode) {
            loadFinishCSS();
            run_function_bool_win(cf, "eb$qs$start");
            if (jssrc)
                jsRunScriptWin(jssrc, "frame.src", 1);
            runScriptsPending(true);
            rebuildSelectors();
        }
    }
    cnzFree(jssrc);
    cf->browseMode = true;
    addToFilename(".browse");
    debugPrint(3, "end parse html from frame");

    t->f1 = cf;
    if (fromget)
        t->contracted = true;
    if (cf->jslink) {
        reconnectTagObject(cdt);
        set_property_bool_t(t, "eb$expf", true);
// run the frame onload function if it is there.
// I assume it should run in the higher frame.
        if(isURL(t->href) && !isDataURI(t->href))
            run_event_t(t, "onload");
    }

// success, frame is expanded
    cf = save_cf;
    return 0;
}

static int frameContractLine(int ln)
{
    Tag *t = line2frame(ln, false);
    if (!t)
        return 1;
    if(!t->contracted) {
        t->contracted = true;
        if(t->action == TAG_DET && t->jslink)
            set_property_bool_t(t, "open", false);
    }
    return 0;
}

bool reexpandFrame(void)
{
	Tag *frametag;
	Tag *cdt;	// contentDocument tag
	Frame *save_cf = cf;
	bool rc;

	cf = newloc_f;
	frametag = cf->frametag;
// even if this frame was closed, I think we're going to want to see it.
	frametag->contracted = false;
	cdt = frametag->firstchild;

// Cut away our tree nodes from the previous document, which are now inaccessible.
	underKill(cdt);

// Warning: subframes of this frame are not removed.
// they hang around in the js system until the entire window is removed.
	freeJSContext(cf);
	delTimers(cf);
	nzFree0(cf->dw);
	cf->dw_l = 0;
	cf->dw_clobber = false;
	nzFree0(cf->hbase);
	nzFree(cf->fileName);
	cf->fileName = newlocation;
	newlocation = 0;
	cf->uriEncoded = false;
	cf->baseset = false;
	cf->xmlMode = false;
	nzFree0(cf->firstURL);
	rc = readFileArgv(cf->fileName, 2, 0);
	if (!rc) {
// serverData was never set, or was freed do to some other error
		fileSize = -1;	// don't print 0
		cf = save_cf;
		return false;
	}

	if (serverData == NULL) {
// frame replaced itself with a playable stream, what to do?
		fileSize = -1;
		cf = save_cf;
		return true;
	}

	if (changeFileName) {
		nzFree(cf->fileName);
		cf->fileName = changeFileName;
		cf->uriEncoded = true;
		changeFileName = 0;
	}

	/* don't print the size of what we just fetched */
	fileSize = -1;

	cf->hbase = cloneString(cf->fileName);
	prepareForBrowse(serverData, serverDataLen);
	if (javaOK(cf->fileName))
		createJSContext(cf);

	debugPrint(3, "parse html from frame replace");
	const int startpos = htmlScanner(serverData, cdt, 0);
	nzFree0(serverData);	// don't need it any more
	cf->browseMode = false;
	cdt->step = 0;
	prerender(startpos);
	cdt->step = 2;

	if (cf->jslink) {
		decorate(startpos, 0);
		set_basehref(cf->hbase);
		if(!cf->xmlMode) {
			loadFinishCSS();
			run_function_bool_win(cf, "eb$qs$start");
				runScriptsPending(true);
			rebuildSelectors();
		}
	}
	cf->browseMode = true;
	addToFilename(".browse");
	debugPrint(3, "end parse html from frame replace");

	if (cf->jslink)
		reconnectTagObject(cdt);
	cf = save_cf;
	return true;
}

/*
-2 = perform error
-1 = poll error
0 = timeout
1 = something to read from stdin

Sets transfers to the number in progress.

At some stage this should probably be generalised to take additional fds
(IRC?) as well. This is here as it calls the curl functions and this keeps that
separate from the other IO handling code.
*/
int transferPoll(int timeout, int *transfers)
{
    struct curl_waitfd curl_stdin_fd = {0, CURL_WAIT_POLLIN, 0};
    struct pollfd poll_stdin_fd = {0, POLLIN, 0};
    int transfering_handles, i;

    if (!curlActive) return poll(&poll_stdin_fd, 1, timeout);
// the curl docs have perform run first so do that
    if (curl_multi_perform(global_multi_handle, &transfering_handles) != CURLM_OK) return -2;
    if (transfers) *transfers = transfering_handles;
// We need to check for completed transfers and handle them
// Use httpConnect as the other side of this mechanism
// Ensure we return to the user eventually
    for (i = 0; i < 10; ++i) {
        struct CURLMsg *m;
        int msgs;
        struct i_get *g;
        m = curl_multi_info_read(global_multi_handle, &msgs);
        if (!m) break;
        if (m->msg == CURLMSG_DONE) { // only message type as of 8.14.1
            CURL *h = m->easy_handle;
            curl_easy_getinfo(h, CURLINFO_PRIVATE, (char **)&g);
            g->state = TRANSFER_STATE_COMPLETE;
            g->curl_code = m->data.result;
            (*g->cb)(g);
        }
    }

    if (curl_multi_poll(
        global_multi_handle, &curl_stdin_fd, 1, timeout, NULL
    ) != CURLM_OK) return -1;
    return !!curl_stdin_fd.revents;
}
