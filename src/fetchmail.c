/* fetchmail.c
 * Get mail using the pop3 protocol.
 * Format the mail in ascii, or in html.
 * Unpack attachments.
 */

#include "eb.h"

#define MHLINE 512 // length of a mail header line
// headers and other information about an email
struct MHINFO {
    struct MHINFO *next, *prev;
    struct listHead components;
    char *start, *end;
    char subject[MHLINE + 4];
    char to[MHLINE];
    char from[MHLINE];
    char reply[MHLINE];
    char date[MHLINE];
    char *boundary;
    char *pretext;
    int boundlen;
// recipients and cc recipients
    char *tolist, *cclist;
    int tolen, cclen;
    char mid[MHLINE]; // message id
    char ref[MHLINE]; // references
    char cfn[MHLINE]; // content file name
    uchar ct, ce; // content type, content encoding
    bool andOthers;
    bool doAttach;
    bool atimage;
    bool pgp;
    bool dispat;
    uchar error64;
    bool startAllocated;
};

static int nattach; // number of attachments
static int nimages; // number of attached images
static bool ignoreImages;
static char *firstAttach; // name of first file
static bool mailIsHtml, mailShowsHtml;
static bool preferPlain;
static char *fm; // formatted mail string
static int fm_l;
static struct MHINFO *lastMailInfo;
static char *lastMailText;
static int lastMailWindowId;
// this string is rather overloaded, and used for different things,
// hopefully not at the same time.
static char *imapLines, *imapPaths;
static int iml_l, imp_l;

static void freeMailInfo(struct MHINFO *w)
{
    struct MHINFO *v;
    while (!listIsEmpty(&w->components)) {
        v = w->components.next;
        delFromList(v);
        freeMailInfo(v);
    }
    nzFree(w->pretext);
    nzFree(w->tolist);
    nzFree(w->cclist);
    nzFree(w->boundary);
    if(w->startAllocated) nzFree(w->start);
    nzFree(w);
}

static void writeAttachment(struct MHINFO *w)
{
    const char *atname;
    int length = w->end - w-> start;
    if ((ismc | ignoreImages | !attimg) && w->atimage)
        return; // image ignored
    if (w->pgp)
        return; // Ignore PGP signatures.
    if (w->error64 == BAD_BASE64_DECODE)
        i_printf(MSG_Abbreviated);
    if (!length) {
        i_printf(MSG_AttEmpty);
        if (w->cfn[0])
            printf(" %s", w->cfn);
        nl();
        atname = "x";
    } else {
        i_printf(MSG_Att);
        atname = getFileName(MSG_FileName, (w->cfn[0] ? w->cfn : 0),
        true, false, length);
        if(!isInteractive) puts(atname);
// X is like x, but deletes all future images
        if (stringEqual(atname, "X")) {
            atname = "x";
            ignoreImages = true;
        }
    }
    if (!ismc && stringEqual(atname, "e")) {
        int cx, svcx = context;
        for (cx = 1; cx < MAXSESSION; ++cx)
            if (!sessionList[cx].lw) break;
        if (cx == MAXSESSION) {
            i_printf(MSG_AttNoBuffer);
        } else {
            cxSwitch(cx, false);
            i_printf(MSG_SessionX, cx);
            if (!looksBinary((uchar *) w->start, length)) {
                diagnoseAndConvert(&w->start, &w->startAllocated, &length, true, true);
                w->end = w->start + length; // in case of realloc
    } else if (binaryDetect & !cw->binMode) {
        if(debugLevel > 0) i_puts(MSG_BinaryData);
        cw->binMode = true;
    }
            if (!addTextToBuffer((pst) w->start, length, 0, false))
                i_printf(MSG_AttNoCopy, cx);
            else {
                if (debugLevel > 0) printf("%d\n", length);
                if (w->cfn[0])
                    cf->fileName = cloneString(w->cfn);
                cw->changeMode = false;
            }
            cxSwitch(svcx, false); // back to where we were
        }
    } else if (!stringEqual(atname, "x")) {
        int fh = open(atname, O_WRONLY | O_BINARY | O_CREAT | O_TRUNC |
        O_CLOEXEC, MODE_rw);
        if (fh < 0) {
            i_printf(MSG_AttNoSave, atname);
            if (ismc)
                exit(1);
        } else {
            int nb = w->end - w->start;
            if (write(fh, w->start, nb) < nb) {
                i_printf(MSG_AttNoWrite, atname);
                if (ismc) exit(1);
            }
            close(fh);
        }
    }
}

static void writeAttachments(struct MHINFO *w)
{
    struct MHINFO *v;
    if (w->doAttach) {
        writeAttachment(w);
    } else {
        foreach(v, w->components)
            writeAttachments(v);
    }
}

static void linkAttachment(struct MHINFO *w)
{
    char *e;
            if (w->start == w->end) {
        debugPrint(3, "skipping empty attachment");
        return;
    }
// The irony - it probably came in base64, I turned it into binary,
// now I'm turning it back into base64, so that edbrowse can once again
// turn it into binary when you click on the hyperlink.
    stringAndString(&imapLines, &iml_l, "<br><a href='data:");
    // can't we pull content-type out of the attachment and put it in here?
    stringAndString(&imapLines, &iml_l,  "unknown");
    stringAndString(&imapLines, &iml_l, ";base64,");
    e = base64Encode(w->start, w->end - w->start, false);
    stringAndString(&imapLines, &iml_l, e);
    nzFree(e);
    if (w->cfn[0]) {
        stringAndString(&imapLines, &iml_l,  "' download='");
        e = htmlEscape(w->cfn);
        stringAndString(&imapLines, &iml_l,  e);
        nzFree(e);
    }
    stringAndString(&imapLines, &iml_l, "' attimg=");
    stringAndChar(&imapLines, &iml_l, (w->atimage ? 'y' : 'n'));
    stringAndString(&imapLines, &iml_l, ">Attachment");
    if (w->cfn[0]) {
        stringAndChar(&imapLines, &iml_l,  ' ');
        e = htmlEscape(w->cfn);
        stringAndString(&imapLines, &iml_l,  e);
        nzFree(e);
    }
    stringAndChar(&imapLines, &iml_l, ' ');
    stringAndString(&imapLines, &iml_l,  conciseSize(w->end - w->start));
    if(w->error64)
        stringAndString(&imapLines, &iml_l, " with base64 encoding errors");
    stringAndString(&imapLines, &iml_l, "</a>\n");
}

static void linkAttachments(struct MHINFO *w)
{
    struct MHINFO *v;
    if (w->doAttach) {
        linkAttachment(w);
    } else {
        foreach(v, w->components)
            linkAttachments(v);
    }
}

// string to hold the returned data from the mail server
static char *mailstring;
static int mailstring_l;
static char *mailbox_url, *message_url;

static int fetchLimit = 100;
static const char envelopeFormatChars[8] = "tfsdznr";
// to from subject date size number
// default is from subject
static const char envelopeFormatDef[8] = "fs";
static char envelopeFormat[8] = "fs";

void setEnvelopeFormat(const char *s)
{
	char c;
	bool something = false;
	int i, j;
// This ugly code differentiates from the init function and changing limit during regular operation
	char *p = (!cw || !(cw->imapMode1|cw->imapMode2) || ismc ? envelopeFormat : cw->imap_env);
	char count[8];

// check
	for(j=0; (c = s[j]); ++j) {
		if(isspaceByte(c)) continue;
		something = true;
		if(!strchr(envelopeFormatChars, c))
			return;
	}

// e command alone resurrects the default
	if(!something) {
		strcpy(p, envelopeFormatDef);
		return;
	}

	memset(count, 0, sizeof(count));
	for(i=0; (c = *s); ++s) {
		if(isspaceByte(c)) continue;
		j = strchr(envelopeFormatChars, c) - envelopeFormatChars;
		if(count[j]) continue;
		count[j] = 1;
		p[i++] = c;
	}
	p[i] = 0;
}

void setFetchLimit(const char *t)
{
	char early = false;
// This ugly code differentiates from the init function and changing limit during regular operation
	int *p = (!cw || !(cw->imapMode1|cw->imapMode2) || ismc ? &fetchLimit : &cw->imap_l);
	skipWhite(&t);
	if(*t == '-')
		early = true, ++t;
	if (!isdigitByte(*t)) {
		i_puts(MSG_NumberExpected);
		return;
	}
	*p = atoi(t);
	if (*p < 1) *p = 1;
	if (*p > 1000) *p = 1000;
	if(early) *p = -*p;
}

/* mail message in a folder */
struct MIF {
	int uid;
	int seqno;
	int size;
	struct MIF *startlist;
	char *subject, *from, *to, *reply;
// references, principal recipient, carbon recipient
	char *refer, *prec, *ccrec;
	time_t sent;
	bool seen, gone, line2;
};

/* folders at the top of an imap system */
static struct FOLDER {
	const char *name;
	const char *path;
	bool children;
	bool skip; // because of imask
	int nmsgs;		/* number of messages in this folder */
	int nfetch;		/* how many to fetch */
	int unread;		/* how many not yet seen */
	int start;
	int uidnext;		/* uid of next message */
	struct MIF *mlist;	/* allocated */
	char *cbase; // allocated
} *topfolders;

static struct MACCOUNT *active_a;
static bool isimap;

static const char *withoutSubstring(const struct FOLDER *f)
{
	int l;
	const char *isub = active_a->isub;
	if(!isub) return f->path;
	l = strlen(isub);
	if(!strncmp(f->path, isub, l)) return f->path + l;
	return f->path;
}

static const char *withoutSubstringPath(const char *p)
{
	int l;
	const char *isub = active_a->isub;
	if(!isub) return p;
	l = strlen(isub);
	if(!strncmp(p, isub, l)) return p + l;
	return p;
}

static int n_folders;
static char *tf_cbase;		/* base of strings for folder names and paths */

static void folderlistByName(const char *line, uchar *list, uchar *first);
static bool examineFolder(CURL * h, struct FOLDER *f, bool dostats);

// This routine mucks with the passed in string, which was allocated
// to receive data from the imap server. So leave it allocated.
static void setFolders(CURL * h)
{
	struct FOLDER *f;
	char *s, *t;
	char *child, *lbrk;
	char qc;		// quote character
	int i;

	imapLines = initString(&iml_l);
	imapPaths = initString(&imp_l);

// Reset things, in case called on refresh
	nzFree0(topfolders);
	nzFree0(tf_cbase);
	n_folders = 0;

	s = mailstring;
	while ((t = strcasestr(s, "LIST ("))) {
		s = t + 6;
		++n_folders;
	}

	topfolders = allocZeroMem(n_folders * sizeof(struct FOLDER));
	f = topfolders;
	s = mailstring;
	while ((t = strcasestr(s, "LIST ("))) {
		s = t + 6;
		lbrk = strpbrk(s, "\r\n");	// line break
		if (!lbrk) continue;
		f->name = emptyString;
		child = s;
		if(*s == ')') // close this section, no children no name
			goto getpath;
		if(*s != '\\') continue;
// s now points to backslash
		child = strcasestr(s, "Children");
		if (child && child < lbrk) {
// HasChildren or HasNoChildren
			f->children = (child[-1] == 's');
			t = child + 8;
		} else {
// Try another one.
			child = strcasestr(s, "Inferiors");
			if (child && child < lbrk) {
				f->children = (child[-1] != 'o');
				t = child + 9;
			}else child = t = s;
		}
		while (*t == ' ') ++t;
		while (*child != '\\') --child;
		if (child < s)	// should never happen
			child = s;
		strmove(child, t);
		lbrk = strpbrk(s, "\r\n");	// recalculate
		if (*s == '\\') {	/* there's a name */
			++s;
			t = strchr(s, ')');
			if (!t || t > lbrk)
				continue;
			while (t > s && t[-1] == ' ')
				--t;
			*t = 0;
			f->name = s;
			s = t + 1;
// \Noselect \UnMarked  not sure what this means but it derails,
// we need to focus on Noselect
			t = strchr(f->name, '\\');
			if(t) {
				while(t > f->name && t[-1] == ' ') --t;
				*t = 0;
			}
// the null folder at the top, like /, isn't really a folder.
			if (stringEqual(f->name, "Noselect"))
				continue;
		}
// now get the path
getpath:
		t = lbrk;
		qc = ' ';
		s = t - 1;
		if (*s == '"')
			qc = '"', --s, --t;
		for (; s > child && *s != qc; --s) ;
		if (s == child) continue;
		f->path = ++s;
		*t = 0;
		if (s == t) continue;
		s = t + 1;
// successfully built this folder, move on to the next one
		++f;
	}

	n_folders = f - topfolders;

/* You don't dare free mailstring, because it's pieces
 * are now part of the folders, name and path etc. */
	tf_cbase = mailstring;
	mailstring = 0;

	if(active_a->maskon) {
		folderlistByName(active_a->masktext, active_a->maskfolder, 0);
	}
	if(active_a->dxon) {
		active_a->dxtrash = 0;
		folderlistByName(active_a->dxtext, active_a->dxfolder, &active_a->dxtrash);
	}

	f = topfolders;
	for (i = 0; i < n_folders; ++i, ++f) {
		if(active_a->maskactive && !active_a->maskfolder[i + 1])
			f->skip = true;
		if(!f->skip) {
			examineFolder(h, f, true);
			continue;
		}
		if(ismc) continue;
		stringAndString(&imapLines, &iml_l, withoutSubstring(f));
		stringAndString(&imapLines, &iml_l, ": ?\n");
		stringAndString(&imapPaths, &imp_l, f->path);
		stringAndChar(&imapPaths, &imp_l, '\n');
	}
}

static struct FOLDER *folderByName(char *line)
{
	int i, j;
	struct FOLDER *f;
	int cnt = 0;

	stripWhite(line);
	if (!line[0]) return 0;

	i = stringIsNum(line);
	if (i > 0 && i <= n_folders)
		return topfolders + i - 1;

	f = topfolders;
	for (i = 0; i < n_folders; ++i, ++f) {
		if (stringEqualCI(withoutSubstring(f), line)) {
// this is the winner
			cnt = 1, j = i;
			break;
		}
		if (strcasestr(withoutSubstring(f), line))
			++cnt, j = i;
	}
	if (cnt == 1)
		return topfolders + j;
	if (cnt) {
		i_printf(MSG_ManyFolderMatch, line);
		f = topfolders;
		for (i = 0; i < n_folders; ++i, ++f)
			if (strcasestr(withoutSubstring(f), line))
				printf("%2d %s\n", i+1, withoutSubstring(f));
	} else {
		i_printf(MSG_NoFolderMatch, line);
	}
	return 0;
}

// same as above but use the paths in the window
static const char *folderByNameW(const Window *w, char *line)
{
	int i, j;
	int cnt = 0;
	const char *p;

	stripWhite(line);
	if (!line[0]) return 0;

	i = stringIsNum(line);
	if (i > 0 && i <= w->dol)
		return (char*)w->r_map[i].text;

	for (i = 1; i <= w->dol; ++i) {
		p = (char*)w->r_map[i].text;
		if (strcasestr(withoutSubstringPath(p), line))
			++cnt, j = i;
	}
	if (cnt == 1)
		return (char*)w->r_map[j].text;
	if (cnt) {
		i_printf(MSG_ManyFolderMatch, line);
		for (i = 1; i <= w->dol; ++i) {
		p = (char*)w->r_map[i].text;
			if (strcasestr(withoutSubstringPath(p), line))
				printf("%2d %s\n", i, withoutSubstringPath(p));
		}
	} else {
		i_printf(MSG_NoFolderMatch, line);
	}
	return 0;
}

// convert a comma separated list of folder names
static void folderlistByName(const char *line, uchar *list, uchar *first)
{
	const char *s = line, *t;
	int j;
	const struct FOLDER *f;
	char single[80];
	memset(list, 0, 256);
	while(*s) {
		t = strchr(s, ',');
		if(!t) t = s + strlen(s);
		j = t - s;
		if(j >= (int)sizeof(single)) --j;
		memcpy(single, s, j);
		single[j] = 0;
		if((f = folderByName(single))) {
			j = f - topfolders + 1;
			if(j < 256) {
				list[j] = true;
				if(first && !*first) *first = j;
			} else {
				printf("folder index for %s >= 256\n", single);
			}
		} else {
			if(single[0])
				i_printf(MSG_NoFolderMatch, single);
		}
		if(*t == ',') ++t;
		s = t;
	}
}

/* data block for the curl ccallback write function in http.c */
static struct i_get callback_data;
static char cerror[CURL_ERROR_SIZE + 1];

static CURLcode getMailData(CURL * h)
{
	CURLcode res;
//  puts("get data");
	cerror[0] = 0;
	callback_data.buffer = initString(&callback_data.length);
	callback_data.move_capable = false;
	res = curl_easy_perform(h);
	mailstring = callback_data.buffer;
	mailstring_l = callback_data.length;
	callback_data.buffer = 0;
	if (!active_a->mc_set) {
		active_a->move_capable = callback_data.move_capable;
		if (debugLevel < 4)
			curl_easy_setopt(h, CURLOPT_VERBOSE, 0l);
		debugPrint(3, "imap is %smove capable",
			   (active_a->move_capable ? "" : "not "));
		active_a->mc_set = true;
	}
	return res;
}

/*********************************************************************
imap emails come in through the headers, not the data.
No kidding! I don't understand it either.
This callback function doesn't use a data block, mailstring is assumed.
*********************************************************************/

static size_t imap_null_callback(char *i, size_t size,
				   size_t nitems, void *data)
{
// params required by prototype but unused
        (void) i;
        (void) data;
	return nitems * size;
}

// after the email has been fetched via pop3 or imap
static void undosOneMessage(void)
{
	int j, k;

	if (mailstring_l >= CHUNKSIZE)
		nl();		/* We printed dots, so we terminate them with newline */

/* Remove DOS newlines. */
	for (j = k = 0; j < mailstring_l; j++) {
		if (mailstring[j] == '\r' && j < mailstring_l - 1
		    && mailstring[j + 1] == '\n')
			continue;
		mailstring[k++] = mailstring[j];
	}
	mailstring_l = k;
	mailstring[k] = 0;
}

static char presentMail(bool *plain);
static bool envelopes(CURL * handle, struct FOLDER *f);
static void isoDecode(char *vl, char **vrp);

static void cleanFolder(struct FOLDER *f)
{
	nzFree0(f->cbase);
	nzFree0(f->mlist);
	f->nmsgs = f->nfetch = f->unread = 0;
}

// search through imap server for a particular string.
// Return 1 if the search ran successfully and found some messages.
// Return 0 for no messages and -1 for error.
static int imapSearch(CURL * handle, struct FOLDER *f, char *line,
	bool unseen, CURLcode *res_p)
{
	char searchtype = 0;
	char *t, *u;
	CURLcode res;
	int cnt;
	int fl = (ismc ? fetchLimit : cw->imap_l);
	bool earliest = false;
	struct MIF *mif;
	char cust_cmd[240];

	if(fl < 0) earliest = true, fl = -fl;
	if (*line && line[1] == ' ' && strchr("sftb", *line)) {
		searchtype = *line;
		line += 2;
	} else if (line[0] && !isspaceByte(line[0]) &&
		   (isspaceByte(line[1]) || !line[1])) {
		i_puts(MSG_ImapSearchHelp);
		return 0;
	}

	stripWhite(line);
// some differences between client and integrated
// integrated can search for unseen messages, without subject or from conjunct
	if(ismc) {
		if(!searchtype) searchtype = 's';
		if (!line[0]) {
			i_puts(MSG_Empty);
				return 0;
		}
	}

	if (strchr(line, '"')) {
		i_puts(MSG_SearchQuote);
		return 0;
	}

	strcpy(cust_cmd, "SEARCH ");
	if (searchtype && cons_utf8)
		strcat(cust_cmd, "CHARSET UTF-8 ");
	if(unseen) strcat(cust_cmd, "UNSEEN ");
	if (searchtype == 's') strcat(cust_cmd, "SUBJECT");
	if (searchtype == 'f') strcat(cust_cmd, "FROM");
	if (searchtype == 't') strcat(cust_cmd, "TO");
	if (searchtype == 'b') strcat(cust_cmd, "BODY");
	if(searchtype) {
		strcat(cust_cmd, " \"");
		strcat(cust_cmd, line);
		strcat(cust_cmd, "\"");
	}
	curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, cust_cmd);
	res = getMailData(handle);
	if (res != CURLE_OK) {
		*res_p = res;
		nzFree0(mailstring);
		return -1;
	}

	t = strstr(mailstring, "SEARCH ");
	if (!t) {
none:
		nzFree0(mailstring);
		if(ismc) i_puts(MSG_NoMatch); else setError(MSG_NoMatch);
		return 0;
	}
	t += 6;
	cnt = 0;
	while (*t == ' ') ++t;
	u = t;
	while (*u) {
		if (!isdigitByte(*u)) break;
		++cnt;
		while (isdigitByte(*u)) ++u;
		skipWhite2(&u);
	}
	if (!cnt) goto none;

	cleanFolder(f);

	f->nmsgs = f->nfetch = cnt;
	if (cnt > fl)
		f->nfetch = fl;
	f->mlist = allocZeroMem(sizeof(struct MIF) * f->nfetch);
	mif = f->mlist;
	u = t;
	while (*u && cnt) {
		int seqno = strtol(u, &u, 10);
		if ((!earliest && cnt <= f->nfetch) ||
		(earliest && mif - f->mlist < f->nfetch)) {
			mif->seqno = seqno;
			++mif;
		}
		--cnt;
		skipWhite2(&u);
	}

	envelopes(handle, f);

	return 1;
}

// The grab parameter grabs the string for the caller, instead of printing it,
// this is for integrated imap where the envelopes become lines in the buffer.
// Symbols for envelope field separator, visible and invisible
#define EFS_V " | "
#define EFS_I '\05'
static void printEnvelope(const struct MIF *mif, char **grab)
{
	char *envp;		// print the envelope concisely
	char *envp_end;
	int envp_l;
	int i, j;
	const char *fs; // format string
	char c;
	const struct MIF *m2;

	envp = initString(&envp_l);
	fs = (ismc ? envelopeFormat : cw->imap_env);
	for (i = 0; (c = fs[i]); ++i) {
// we don't honor n in a buffer, you already have the line numbers, just type n
		if(c == 'n' && !ismc) continue;
		switch(c) {
		case 'f':
			stringAndString(&envp, &envp_l, mif->from[0] ? mif->from : mif->reply);
			break;
		case 'r':
			if(!mif->seen)
				stringAndChar(&envp, &envp_l, '*');
			break;
		case 't':
			stringAndString(&envp, &envp_l, mif->to[0] ? mif->to : mif->prec);
			break;
		case 's':
			stringAndString(&envp, &envp_l, mif->subject);
			break;
		case 'd':
			if (mif->sent)
				stringAndString(&envp, &envp_l, conciseTime(mif->sent));
			break;
		case 'z':
			stringAndString(&envp, &envp_l, conciseSize(mif->size));
			break;
		case 'n':
			for(m2 = mif->startlist, j = 1; m2 != mif; ++m2)
				if(!m2->gone) ++j;
			stringAndNum(&envp, &envp_l, j);
			break;
		}
// put in the delimiter
		if(c != 'r' && fs[i + 1] && !stringEqual(fs + i + 1, "n"))
			stringAndString(&envp, &envp_l, EFS_V);
	}

	envp_end = envp + envp_l;
	isoDecode(envp, &envp_end);
	*envp_end = 0;

	if(!grab) {
// Resulting line could contain utf8, use the portable puts routine.
		eb_puts(envp);
		nzFree(envp);
	} else {
		*grab = envp;
	}
}

static void viewAll(struct FOLDER *f)
{
	int j;
	struct MIF *mif = f->mlist;
	for (j = 0; j < f->nfetch; ++j, ++mif) {
		if (!mif->gone)
			printEnvelope(mif, 0);
	}
}

static bool expunge(CURL * h)
{
	CURLcode res;
	curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, "EXPUNGE");
	res = getMailData(h);
	nzFree0(mailstring);
	return res == CURLE_OK;
}

/*********************************************************************
This function deletes or moves all the emails you have fetched,
or all the emails from a particular sender.
This is the stand-alone email client, it is not used by integrated imap.
Within an edbrowse session you might do the same thing by
,d
g/personalized loan/d
g/Flintstones/ .m cartoons
The edbrowse commands are optimized. I gather the uids of the emails
together in one list and send one message to the imap server.
Thus deleting or moving 600 emails is lightning fast.
Not so here. This function is not optimized.
I operate on each email in turn, and it can be slow for a lot of emails.
This function could be optimized, but nobody cares.
I am the only one who uses this interface, other people seem to hate it.
And I never fetch more than a couple dozen envelopes at a time.
*********************************************************************/

static bool bulkMoveDelete(CURL * handle, struct FOLDER *f,
			  struct MIF *this_mif, char key, char subkey,
			  struct FOLDER *destination)
{
	CURLcode res;
	char cust_cmd[80];
	int j;
	struct MIF *mif = f->mlist;
	char *t, *fromline = 0;
	bool deleted = false;

	if (key == 'f') {
		fromline = this_mif->from;
		if (!fromline[0]) {
			i_puts(MSG_NoFromLine);
			return 0;
		}
	}

	for (j = 0; j < f->nfetch; ++j, ++mif) {
		bool delflag = false;
		if (mif->gone)
			continue;
		if (fromline && !stringEqual(fromline, mif->from))
			continue;
		if (subkey == 'm') {
			createFormattedString(&t, "UID %s %d \"%s\"",
				     (active_a->move_capable ? "MOVE" : "COPY"),
				     mif->uid, destination->path);
			curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, t);
			free(t);
			res = getMailData(handle);
			nzFree0(mailstring);
			if (res != CURLE_OK)
				goto abort;
			if (active_a->move_capable) mif->gone = true;
			else delflag = true;
		}

		if (subkey == 'd' || delflag) {
			sprintf(cust_cmd, "UID STORE %d +FLAGS (\\DELETED)", mif->uid);
			curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, cust_cmd);
			res = getMailData(handle);
			nzFree(mailstring);
			if (res != CURLE_OK)
				goto abort;
			deleted = true;
			mif->gone = true;
		}
	}

	if(deleted && !expunge(handle)) goto abort;
	return true;

abort:
	return false;
}

// go back into a folder after a disconnect and reconnect
static bool refolder(CURL *h, struct FOLDER *f, CURLcode res1)
{
	CURLcode res2;
	char *t;
// We should check here that res1 is the right kind of error,
// If some other error code then return false;
// Let's at least print it out.
	if(res1 != CURLE_OK && debugLevel >= 3) ebcurl_setError(res1, "mail://url-unspecified", 1, cerror);
	createFormattedString(&t, "SELECT \"%s\"", f->path);
	curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, t);
	free(t);
	res2 = getMailData(h);
	nzFree0(mailstring);
	if(res2 == CURLE_OK) {
		debugPrint(2, "reconnect to %s", withoutSubstring(f));
		return true;
	}
	debugPrint(1, "reconnect to %s failed", withoutSubstring(f));
	if(debugLevel >= 1) ebcurl_setError(res2, "mail://url-unspecified", 1, cerror);
	return false;
}

// Try a command, not intended to return data, twice,
// the second time selecting the folder after a possible disconnect.
// path is the internal name of the folder.
// If no good after the second attempt, set the curl error and return false.
static bool tryTwice(CURL *h, const char *path, const char *cmd)
{
	struct FOLDER f0;
	memset(&f0, 0, sizeof(f0));
	f0.path = path;
	CURLcode res;
	bool retry = false;

	curl_easy_setopt(h, CURLOPT_VERBOSE, (long) (debugLevel >= 4));

again:
	curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, cmd);
	res = getMailData(h);
	nzFree0(mailstring);
	if (res != CURLE_OK) {
		if(retry || !refolder(h, &f0, res))
			goto abort;
		retry = true;
		goto again;
	}
return true;

abort:
	ebcurl_setError(res, cf->firstURL, 0, cerror);
	return false;
}

// download the email from the imap server
static bool partread;
static CURLcode downloadBody(CURL *h, struct FOLDER *f, int uid)
{
	CURLcode res;
	char *p = percentString(f->path, 0);
	createFormattedString(&message_url, "%s%s;UID=%u", mailbox_url, p, uid);
	nzFree(p);
//	puts(message_url);
	setCurlURL(h, message_url);
	curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, NULL);
	curl_easy_setopt(h, CURLOPT_NOBODY, 0L);
	res = getMailData(h);
	undosOneMessage();
	  nzFree0(message_url);
// put the url back
	setCurlURL(h, mailbox_url);
	return res;
}

// scan through the messages in a folder
static char postkey;
static void scanFolder(CURL * handle, struct FOLDER *f)
{
	struct FOLDER *g;
	struct MIF *mif;
	int j, j2;
	CURLcode res = CURLE_OK;
	char *t;
	char key;
	bool plain = false;
	int fl = (ismc ? fetchLimit : cw->imap_l);
	bool earliest = false;
	char cust_cmd[80];
	char inputline[80];
	bool delflag, retry;

	if(fl < 0) earliest = true, fl = -fl;
	if (!f->nmsgs) {
		i_puts(MSG_NoMessages);
		return;
	}

// tell the server to descend into this folder
	createFormattedString(&t, "SELECT \"%s\"", f->path);
	curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, t);
	free(t);
	res = getMailData(handle);
	nzFree(mailstring);
	if (res != CURLE_OK) {
abort:
		ebcurl_setError(res, mailbox_url, 1, cerror);
		i_puts(MSG_EndFolder);
		return;
	}

showmessages:

	mif = f->mlist;
	for (j = 0; j < f->nfetch; ++j, ++mif) {
		if (mif->gone) continue;
reaction:
		printEnvelope(mif, 0);
action:
		delflag = retry = partread = false;
		postkey = 0;
		if(isInteractive) printf("? ");
		fflush(stdout);
// include +-^$ for some other options
		key = getLetter("h?qvbe=lfdsmnp gtrRwWuUa/");
		printf("\b");
		if(isInteractive) printf("\b\b");
		fflush(stdout);
		if(key == '+') key = 'n';
		if(key == '-') key = 'p';
		if (key == '?' || key == 'h') {
			i_puts(MSG_ImapMessageHelp);
			goto action;
		}

		if (key == 'q') {
			i_puts(MSG_Quit);
imap_done:
/* at this point we should say goodbye to imap and to curl, but on some servers,
 * and under some anomalous situations, it can take over a minute.
 * We don't lose anything by simply dropping the socket.
			curl_easy_cleanup(handle);
 */
			exit(0);
		}

		if (key == '/') {
			i_printf(MSG_Search);
			fflush(stdout);
			if (!fgets(inputline, sizeof(inputline), stdin))
				goto imap_done;
			if(!isInteractive) printf("%s", inputline);
research:
			j2 = imapSearch(handle, f, inputline, false, &res);
			if(j2 == 0) goto reaction;
			if(j2 < 0) {
				if(retry || !refolder(handle, f, res))
					goto abort;
				retry = true;
				goto research;
			}
			if (debugLevel > 0) {
				if (f->nmsgs > f->nfetch)
					i_printf(MSG_ShowLast + earliest, f->nfetch, f->nmsgs);
				else
					i_printf(MSG_MessagesX, f->nmsgs);
			}
			goto showmessages;
		}

		if(strchr("wWuUa", key))
			postkey = key, key = ' ';

dispmail:
		if (key == ' ' || key == 'g' || key == 't') {
			if(key == 't') plain = true;

			res = downloadBody(handle, f, mif->uid);
			if(res != CURLE_OK) goto abort;

			key = presentMail(&plain);
// presentMail has already freed mailstring
			mif->seen = true;
			retry = false; // user has issued another command
			postkey = 0;
			if(partread && !refolder(handle, f, res)) key = 's';
			if(key == 'g') goto dispmail;
			if(strchr("wua", key)) goto reaction;
		}

		if (key == 'p') {
			j2 = j;
			while(--j >= 0) {
				--mif;
				if(!mif->gone) break;
			}
			if(j >= 0)
				goto reaction;
			i_puts(MSG_NoPrevMail);
			mif = f->mlist + (j = j2);
			goto reaction;
		}

dollar:
		if (key == '$') {
			j = f->nfetch;
			mif = f->mlist + j;
			while(--j >= 0) {
				--mif;
				if(!mif->gone) goto reaction;
			}
			return;
		}

		if (key == '^') {
			j = 0;
			mif = f->mlist;
			while(j < f->nfetch) {
				if(!mif->gone) goto reaction;
				++j, ++mif;
			}
// we can't possibly be here!
			j = 0, mif = f->mlist;
			goto reaction;
		}

		if (key == 'v') {
			static const char delim[] = "----------";
			puts(delim);
			viewAll(f);
			puts(delim);
			goto reaction;
		}

		if (key == 'b' || key == 'f') {
			char subkey;
			g = 0;
			if (key == 'b')
				i_printf(MSG_Batch);
			else
				i_printf(MSG_From, mif->from);
			fflush(stdout);
			subkey = getLetter("mdx");
			printf("\b");
			if (subkey == 'x') {
				i_puts(MSG_Abort);
				goto reaction;
			}
			if (subkey == 'd') {
				i_puts(MSG_Delete);
				if(active_a->dxtrash && !active_a->dxfolder[f + 1 - topfolders]) {
					if(!active_a->move_capable) {
						puts("not move capable");
						goto reaction;
					}
					subkey = 'm';
					g = topfolders + active_a->dxtrash - 1;
					goto rebulk;
				}
			}
			if (subkey == 'm') {
				i_printf(MSG_MoveTo);
				fflush(stdout);
				if (!fgets(inputline, sizeof(inputline), stdin))
					goto imap_done;
				if(!isInteractive) printf("%s", inputline);
				g = folderByName(inputline);
				if (!g || g == f) {
// should have a better error message here.
					i_puts(MSG_Abort);
					goto reaction;
				}
			}
rebulk:
			if(!bulkMoveDelete(handle, f, mif, key, subkey, g)) {
				if(retry || !refolder(handle, f, res))
					goto abort;
				retry = true;
				goto rebulk;
			}
// If current mail is gone, step ahead.
			if (mif->gone)
				continue;
			goto reaction;
		}

		if (key == 's') {
			i_puts(MSG_Stop);
			return;
		}

		if (key == '=') {
			struct MIF *p = f->mlist;
			int n = 0;
			int i;
			for (i = 0; i < f->nfetch; ++i) {
				if (!p->gone) ++n;
				++p;
			}
			i_printf(MSG_MessagesX, n);
			goto reaction;
		}

		if (key == 'l') {
			i_printf(MSG_Limit);
			fflush(stdout);
			if (!fgets(inputline, sizeof(inputline), stdin))
				goto imap_done;
			if (inputline[0] == '\n')
				i_printf(MSG_FetchN, fl);
			else {
				setFetchLimit(inputline);
				fl = fetchLimit;
				earliest = false;
				if(fl < 0) earliest = true, fl = -fl;
			}
			goto reaction;
		}

		if (key == 'e') {
			i_printf(MSG_Envelope);
			fflush(stdout);
			if (!fgets(inputline, sizeof(inputline), stdin))
				goto imap_done;
			setEnvelopeFormat(inputline);
			goto reaction;
		}

		if (key == 'm') {
			i_printf(MSG_MoveTo);
			fflush(stdout);
			if (!fgets(inputline, sizeof(inputline), stdin))
				goto imap_done;
			if(!isInteractive) printf("%s", inputline);
			g = folderByName(inputline);
			if (g && g != f) {
re_move:
				createFormattedString(&t, "UID %s %d \"%s\"",
					     (active_a->move_capable ? "MOVE" : "COPY"),
					     mif->uid, g->path);
				curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, t);
				free(t);
				res = getMailData(handle);
				nzFree(mailstring);
				if (res != CURLE_OK) {
					if(retry || !refolder(handle, f, res))
						goto abort;
					retry = true;
					goto re_move;
				}
				if (active_a->move_capable) mif->gone = true;
				else delflag = true;
			} else{
				if(g) i_puts(MSG_SameFolder);
				goto reaction;
			}
		}

	if(key == 'r' || key == 'R') {
		i_puts(MSG_MailRead + (key == 'R'));
reunread:
		sprintf(cust_cmd, "UID STORE %d %cFLAGS (\\SEEN)", mif->uid, (key == 'r' ? '+' : '-'));
		curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, cust_cmd);
		res = getMailData(handle);
		nzFree(mailstring);
		if (res != CURLE_OK) {
			if(retry || !refolder(handle, f, res))
				goto abort;
			retry = true;
			goto reunread;
		}
		mif->seen = (key == 'r');
		goto reaction;
	}

		if (key == 'd') {
			delflag = true;
			i_puts(MSG_Delete);
		}

		if (!delflag) continue;
redelete:
// does delete really mean move to trash?
		if(active_a->dxtrash && !active_a->dxfolder[f + 1 - topfolders]) {
			if(!active_a->move_capable) {
				puts("not move capable");
				goto reaction;
			}
			key = 'm', delflag = false;
			g = topfolders + active_a->dxtrash - 1;
			goto re_move;
		}
		sprintf(cust_cmd, "UID STORE %d +FLAGS (\\DELETED)", mif->uid);
		curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, cust_cmd);
		res = getMailData(handle);
		nzFree(mailstring);
		if (res != CURLE_OK) {
			if(retry || !refolder(handle, f, res))
				goto abort;
			retry = true;
			goto redelete;
		}
		mif->gone = true;
		if(!expunge(handle)) goto abort;
	}

	i_puts(MSG_EndFolder);
	key = '$';
	goto dollar;
}

// \" is an escaped quote inside the string.
static char *nextRealQuote(char *p)
{
	char *q = p, *r;
	char c;
	for (; (c = *p); ++p) {
		if (c == '\\' && p[1] == '"') {
			*q++ = '"';
			++p;
			continue;
		}
		if (c == '"')
			break;
		*q++ = c;
	}
	if (!c)
		return 0;
	for (r = q; q <= p; ++q)
		*q = ' ';
	return r;
}

static bool grabEmailFromEnvelope(char **t0,
char **name, char **addr)
{
	char *t = *t0, *u;
	if(!strncmp(t, "NIL ", 4)) {
		t += 4;
	} else if(*t == '{') {
		 int l = strtol(t+1, &t, 10);
		if(*t == '}') ++t;
		// with number in braces, subject is on next line.
// isspace takes us past crlf
		while(isspaceByte(*t)) ++t;
		u = t + l;
		*u = 0;
// allow for quotes either side
		if(*t == '"' && u[-1] == '"') ++t, u[-1] = 0;
		if(name) *name = t;
		*t0 = t = u + 2;
	} else {
		if(*t != '"') return false;
		u = nextRealQuote(++t);
		if (!u)
			return false;
		*u = 0;
		if(name) *name = t;
		*t0 = t = u + 2;
	}
// next should come NIL "email" "domain"
	if (strncmp(t, "NIL \"", 5))
		return false;
	t += 5;
	u = strchr(t, '"');
	if (!u)
		return false;
	*u = '@';
	u += 2;
	if (*u != '"')
		return false;
	strmove(strchr(t, '@') + 1, u + 1);
	u = strchr(t, '"');
	if (!u)
		return false;
	if(addr)
		*addr = t;
	*u = 0;
	*t0 = u + 1;
	return true;
}

static bool envelopes(CURL * handle, struct FOLDER *f)
{
	int j;
	char *t, *u;
	CURLcode res;
	int sublength;
	char cust_cmd[80];
	char nf[24]; // next fetch
	char *sfp; // start fetch pointer
	char *nfp; // next fetch pointer
	struct MIF *mif;

// when this comes from a search, not a normal descend,
// the emails are not in order, and we can't use a range.
// Check for this and build a list instead.
	imapLines = initString(&iml_l);
	mif = f->mlist;
	if(mif->seqno == f->start) {
		for (j = 1, ++mif; j < f->nfetch; ++j, ++mif)
			if(mif->seqno != mif[-1].seqno + 1) break;
		if(j == f->nfetch) goto range;
	}

// Ouch! Make the list.
	mif = f->mlist;
	for (j = 0; j < f->nfetch; ++j, ++mif) {
		if(j) stringAndChar(&imapLines, &iml_l, ',');
	stringAndNum(&imapLines, &iml_l, mif->seqno);
	}

range:
// capture the uids
	if(*imapLines) {
		createFormattedString(&t, "FETCH %s UID", imapLines);
	} else {
		sprintf(cust_cmd, "FETCH %d:%d UID", f->start, f->start + f->nfetch - 1);
		t = cust_cmd;
	}
	curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, t);
	if(*imapLines) free(t);

// this data comes in through the header function, or the write function,
// or both, or I really don't know. header seems to be more reliable so here we go.
	curl_easy_setopt(handle, CURLOPT_HEADERFUNCTION, eb_curl_callback);
	curl_easy_setopt(handle, CURLOPT_HEADERDATA, &callback_data);
	curl_easy_setopt(handle, CURLOPT_WRITEFUNCTION, imap_null_callback);

	res = getMailData(handle);

// and put things back
	curl_easy_setopt(handle, CURLOPT_WRITEFUNCTION, eb_curl_callback);
	curl_easy_setopt(handle, CURLOPT_HEADERFUNCTION, NULL);
	curl_easy_setopt(handle, CURLOPT_HEADERDATA, NULL);

	if (res != CURLE_OK) goto abort;
//	FILE *z; z = fopen("ms1", "we"); fprintf(z, "%s", mailstring); fclose(z);

	t = mailstring;
	for (j = 0; j < f->nfetch; ++j) {
		mif = f->mlist + j;
// defaults
		mif->startlist = f->mlist;
		mif->subject = emptyString;
		mif->from = emptyString;
		mif->to = emptyString;
		mif->reply = emptyString;
		mif->prec = emptyString;
		mif->ccrec = emptyString;

		if(!t || !(t = strstr(t, "FETCH (UID "))) {
			printf("mail %d has no uid, operations will not work!\n", mif->seqno);
			continue;
		}
		t += 11;
		while (*t == ' ') ++t;
		if (isdigitByte(*t))
			mif->uid = atoi(t);
		else
			printf("mail %d has no uid, operations will not work!\n", mif->seqno);
	}
		nzFree0(mailstring);

// get envelopes
	if(*imapLines) {
		createFormattedString(&t, "FETCH %s ALL", imapLines);
	} else {
		sprintf(cust_cmd, "FETCH %d:%d ALL", f->start, f->start + f->nfetch - 1);
		t = cust_cmd;
	}
	curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, t);
	if(*imapLines) free(t);

/*********************************************************************
Originally I used the WRITEFUNCTION to get the envelope data.
That returns the untagged line, and that was right 99% of the time.
That held the entire envelope.
But once in a while the envelope continued on the next line,
the body line, the other line, whatever you call it.
For that eventuality I have to use the HEADERFUNCTION as well.
Both do the same thing, the same function, gather data.
But now I get the untagged line twice.
I need to use the header function without the write function.
If I leave the write function null, curl core dumps.
I have to use a stub function. You'll see below.
*********************************************************************/

	curl_easy_setopt(handle, CURLOPT_HEADERFUNCTION, eb_curl_callback);
	curl_easy_setopt(handle, CURLOPT_HEADERDATA, &callback_data);
	curl_easy_setopt(handle, CURLOPT_WRITEFUNCTION, imap_null_callback);
	res = getMailData(handle);
// and put things back
	curl_easy_setopt(handle, CURLOPT_WRITEFUNCTION, eb_curl_callback);
	curl_easy_setopt(handle, CURLOPT_HEADERFUNCTION, NULL);
	curl_easy_setopt(handle, CURLOPT_HEADERDATA, NULL);
	if (res != CURLE_OK) {
abort:
		nzFree(imapLines);
		ebcurl_setError(res, mailbox_url, (ismc ? 2 : 0), cerror);
		nzFree0(mailstring);
		return false;
	}
//	FILE *z; z = fopen("ms2", "we"); fprintf(z, "%s", mailstring); fclose(z);

// Don't free mailstring, we're using pieces of it
	f->cbase = mailstring;
	sfp = mailstring;
	mailstring = 0;

	for (j = 0; j < f->nfetch; ++j) {
		mif = f->mlist + j;
		nfp = 0;
		if(j < f->nfetch - 1) {
			sprintf(nf, "* %d FETCH ", mif[1].seqno);
			nfp = strstr(sfp, nf); // find next fetch
		}
		if(nfp) nfp[-1] = 0;

/*********************************************************************
Before we start cracking, here are a couple of illustrative examples.
You can get these, or another envelope that doesn't seem to parse
correctly, by db4. Note in the second example,
that the encoded subject is 105 bytes, which matches {105}
* 358 FETCH (FLAGS (\Seen $HasAttachment) INTERNALDATE "03-Dec-2022 12:57:23 +0000" RFC822.SIZE 121285 ENVELOPE ("Sat, 03 Dec 2022 12:57:12 +0000" "Your Daily Digest for Sat, Dec 03" ((NIL NIL "USPSInformeddelivery" "email.informeddelivery.usps.com")) ((NIL NIL "USPSInformeddelivery" "email.informeddelivery.usps.com")) ((NIL NIL "USPSInformeddelivery" "email.informeddelivery.usps.com")) ((NIL NIL "KWNRE" "comcast.net")) NIL NIL NIL "<20221203125712.0a463f28d45908a3@email.informeddelivery.usps.com>"))
* 359 FETCH (FLAGS ($HasNoAttachment) INTERNALDATE "03-Dec-2022 16:06:55 +0000" RFC822.SIZE 33094 ENVELOPE ("3 Dec 2022 16:01:33 +0000" {105}
=?Windows-1252?Q?Wendy=2C_very_important=2E_=28Note=3A_Failur?= =?Windows-1252?Q?e_to_act_in_time=85=29?= (("Publishers Clearing House" NIL "PublishersClearingHouse" "e.superprize.pch.com")) (("Publishers Clearing House" NIL "PublishersClearingHouse" "e.superprize.pch.com")) (("Publishers Clearing House" NIL "PublishersClearingHouse" "e.superprize.pch.com")) (("Wendy Dahlke" NIL "kwnre" "comcast.net")) NIL NIL NIL "<543.30570379008.202212031601292260087.0123746943@e.superprize.pch.com>"))
* 360 FETCH (FLAGS ($HasNoAttachment) INTERNALDATE "04-Dec-2022 06:27:36 +0000" RFC822.SIZE 7083 ENVELOPE ("Sun, 4 Dec 2022 06:27:35 +0000" "Discover The Power Of Comparison Shopping" (({21}
Plan Offers, Medicare NIL "deck" "uniqueencrypter.com")) (({21}
Plan Offers, Medicare NIL "deck" "uniqueencrypter.com")) (({21}
Plan Offers, Medicare NIL "deck" "uniqueencrypter.com")) ((NIL NIL "kwnre" "comcast.net")) NIL NIL NIL "<01000184dbd191f0-a0febe67-5ffe-4875-b066-8bf71e7bcedb-000000@email.amazonses.com>"))
* 361 FETCH (FLAGS ($HasNoAttachment) INTERNALDATE "04-Dec-2022 08:26:13 +0000" RFC822.SIZE 5968 ENVELOPE ("Sun, 4 Dec 2022 08:26:11 +0000" "=?UTF-8?B?4biMbyB5b3Ugd2FrZSB1cCDhua1pcmVkLCB3aXRoIGRyeSBza2luICYgIOG2gWFtYWdlZCBoYWlyPw==?=" (({20}
"=?UTF-8?Q?BLlSSY?=" NIL "WeCare4U" "cateringadvetiser.com")) (({20}
"=?UTF-8?Q?BLlSSY?=" NIL "WeCare4U" "cateringadvetiser.com")) (({20}
"=?UTF-8?Q?BLlSSY?=" NIL "WeCare4U" "cateringadvetiser.com")) ((NIL NIL "kwnre" "comcast.net")) NIL NIL NIL "<01010184dc3e266d-c67755c2-facc-4650-9375-f85825069dd6-000000@us-west-2.amazonses.com>"))
*********************************************************************/

// if no envelope then nothing to do really
		t = strstr(sfp, "ENVELOPE (");
		if (!t) goto next_m;

// pull out subject, reply, etc
		t += 10;
		while (*t == ' ') ++t;
// date first, and it must be quoted.
// We don't use this date because it isn't standardized,
// it's whatever the sender's email client puts on the Date field.
// We use INTERNALDATE later.
		if(!strncmp(t, "NIL", 3)) {
			t += 3;
		} else {
			if (*t != '"') goto next_m;
			t = strchr(++t, '"');
			if (!t) goto next_m;
			++t;
	}

// subject next, I'll assume it is always quoted
		while (*t == ' ') ++t;
		if(!strncmp(t, "NIL ", 4)) { // missing subject
			t += 4;
			goto doreply;
		}

// imap sometimes has number in braces, don't know why
		sublength = -1;
		if(*t == '{') {
			 sublength = strtol(t+1, &t, 10);
			if(*t == '}') ++t;
		// with number in braces, subject is on next line.
// isspace takes us past crlf
			while(isspaceByte(*t)) ++t;
		}

		if (*t == '"') {
			++t;
			u = nextRealQuote(t);
		} else {
			mif->line2 = true;
			u = t + sublength;
			if(sublength <= 0 || sublength >= (int)strlen(t))
				u = 0; // out of bounds
		}

		if (!u) goto next_m;
		*u = 0;
		if (*t == '[' && u[-1] == ']')
			++t, u[-1] = 0;
		mif->subject = t;
		t = u + 1;

doreply:
		while (*t == ' ') ++t;
		if (t[0] != '(' || t[1] != '(')
			goto doref;
		t += 2;
		if (!grabEmailFromEnvelope(&t, &mif->from, &mif->reply))
			goto doref;

// We have parsed from-reply in block 1, block 4 contains the recipients,
// Don't know what is in blocks 2 and 3.
// shouldn't we be checking for (( or NIL here?
		u = strstr(t, "(("); // block 2
		if(!u) goto doref;
		t = u + 2;
		u = strstr(t, "(("); // block 3
		if(!u) goto doref;
		t = u + 2;
		u = strstr(t, "(("); // block 4
		if(!u) goto doref;
		t = u + 2;
		if (!grabEmailFromEnvelope(&t, &mif->to, &mif->prec))
			goto doref;

// block 5 is the carbon copies, I guess, I don't know.
// It doesn't have to be there.
// Block 6 is bcc.
#if 0
		u = strstr(t, ")) (("); // block 5
		u = strstr(t, ")) NIL (("); // block 6
		if(!u) goto doref;
		t = u + 5;
		if (!grabEmailFromEnvelope(&t, &f->ccrec, 0))
			goto doref;
#endif

//		printf("%d,%d:%s|%s|%s|%s|%s\n", j, mif->seqno, mif->from, mif->reply, mif->to, mif->prec, mif->subject);

doref:
/* find the reference string, for replies */
		u = strstr(t, " \"<");
		if (!u) goto doflags;
		t = u + 2;
		u = strchr(t, '"');
		if (!u) goto doflags;
		*u = 0;
		mif->refer = t;	// not used
		t = u + 1;

doflags:
/* flags, mostly looking for has this been read */
		u = strstr(t, "FLAGS (");
		if(!u) {
// sometimes flags and stuff comes at the beginning.
// It should be somewhere!
			t = sfp;
			u = strstr(t, "FLAGS (");
		}
		if (!u)
			goto dodate;
		t = u + 7;
		if (strstr(t, "\\Seen"))
			mif->seen = true;
		else
			++f->unread;

dodate:
		u = strstr(t, "INTERNALDATE ");
		if (!u) goto dosize;
		t = u + 13;
		while (*t == ' ')
			++t;
		if (*t != '"')
			goto dosize;
		++t;
		u = strchr(t, '"');
		if (!u) goto dosize;
		*u = 0;
		mif->sent = parseHeaderDate(t);
		t = u + 1;

dosize:
		u = strstr(t, "SIZE ");
		if (!u) goto next_m;
		t = u + 5;
		if (!isdigitByte(*t)) goto next_m;
		mif->size = atoi(t);

next_m:
	if(!nfp) break;
	sfp = nfp;
	}

	nzFree(imapLines); // in case it was a list
	return true;
}

// examine the specified folder, gather message envelopes
static bool examineFolder(CURL * handle, struct FOLDER *f, bool dostats)
{
	int j;
	int fl = (ismc ? fetchLimit : cw->imap_l);
	bool earliest = false, retry = false;
	char *t;
	CURLcode res;

	if(fl < 0) earliest = true, fl = -fl;
	cleanFolder(f);

/* interrogate folder */
again:
	createFormattedString(&t, "SELECT \"%s\"", f->path);
	curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, t);
	free(t);
	res = getMailData(handle);
	if (res != CURLE_OK) {
		nzFree0(mailstring);
		if(!retry) { retry = true; goto again; }
		ebcurl_setError(res, mailbox_url, (ismc ? 2 : 0), cerror);
		return false;
	}

/* look for message count */
	t = strstr(mailstring, " EXISTS");
	if (t) {
		while (*t == ' ') --t;
		if (isdigitByte(*t)) {
			while (isdigitByte(*t)) --t;
			++t;
			f->nmsgs = atoi(t);
		}
	}
	f->nfetch = f->nmsgs;
	if (f->nfetch > fl)
		f->nfetch = fl;
	f->start = 1;
	if (f->nmsgs > f->nfetch && !earliest)
		f->start += (f->nmsgs - f->nfetch);

	t = strstr(mailstring, "UIDNEXT ");
	if (t) {
		t += 8;
		while (*t == ' ')
			++t;
		if (isdigitByte(*t))
			f->uidnext = atoi(t);
	}

	nzFree(mailstring);
	if (dostats) {
		if(!ismc) { // running within a buffer
			char brief[12];
			stringAndString(&imapLines, &iml_l, withoutSubstring(f));
			sprintf(brief, ": %d\n", f->nmsgs);
			stringAndString(&imapLines, &iml_l, brief);
			stringAndString(&imapPaths, &imp_l, f->path);
			stringAndChar(&imapPaths, &imp_l, '\n');
			return true;
		}
		j = f - topfolders + 1;
		if(active_a->maskactive && (j >= (int)sizeof(active_a->maskfolder) || !active_a->maskfolder[j]))
			return true; // not in mask, don't print
		printf("%2d %s", j, withoutSubstring(f));
/*
		if (f->children)
			printf(" with children");
*/
		printf(", ");
		i_printf(MSG_MessagesX, f->nmsgs);
		return true;
	}

	if (!f->nmsgs)
		return true;

/* get some information on each message */
	f->mlist = allocZeroMem(sizeof(struct MIF) * f->nfetch);
	for (j = 0; j < f->nfetch; ++j) {
		struct MIF *mif = f->mlist + j;
		mif->seqno = f->start + j;
	}

	if(!envelopes(handle, f)) return false;

	if (debugLevel > 0 && ismc) {
		if (f->nmsgs > f->nfetch)
			i_printf(MSG_ShowLast + earliest, f->nfetch, f->nmsgs);
		else
			i_printf(MSG_MessagesX, f->nmsgs);
	}

	return true;
}

/* find the last mail in the local unread directory */
static int unreadMax, unreadMin, unreadCount;
static int unreadBase;		/* find min larger than base */

static void unreadStats(void)
{
	const char *f;
	int n;

	unreadMax = 0;
	unreadMin = 0;
	unreadCount = 0;

	while ((f = nextScanFile(mailUnread))) {
		if (!stringIsNum(f))
			continue;
		n = atoi(f);
		if (n > unreadMax)
			unreadMax = n;
		if (n > unreadBase) {
			if (!unreadMin || n < unreadMin)
				unreadMin = n;
			++unreadCount;
		}
	}
}

static char *umf;		/* unread mail file */
static char *umf_end;
static int umfd;		/* file descriptor for the above */
/* convert mail message to/from utf8 if need be. */
/* This isn't really right, cause it should be done per mime component. */
static char *mailu8;
static int mailu8_l;

static CURL *newFetchmailHandle(const char *username, const char *password)
{
	CURLcode res;
	CURL *h = curl_easy_init();
	if (!h)
		i_printfExit(MSG_LibcurlNoInit);

	if(curlCiphers)
		curl_easy_setopt(h, CURLOPT_SSL_CIPHER_LIST, curlCiphers);
	if(curlIPV == 4)
		curl_easy_setopt(h, CURLOPT_IPRESOLVE, CURL_IPRESOLVE_V4);
	if(curlIPV == 6)
		curl_easy_setopt(h, CURLOPT_IPRESOLVE, CURL_IPRESOLVE_V6);
	curl_easy_setopt(h, CURLOPT_ERRORBUFFER, cerror);
	curl_easy_setopt(h, CURLOPT_BUFFERSIZE, CHUNKSIZE);
	curl_easy_setopt(h, CURLOPT_CONNECTTIMEOUT, mailTimeout);
	curl_easy_setopt(h, CURLOPT_WRITEFUNCTION, eb_curl_callback);
	curl_easy_setopt(h, CURLOPT_WRITEDATA, &callback_data);
	curl_easy_setopt(h, CURLOPT_VERBOSE, 1l);
	curl_easy_setopt(h, CURLOPT_DEBUGFUNCTION, ebcurl_debug_handler);
	curl_easy_setopt(h, CURLOPT_DEBUGDATA, &callback_data);

	curl_netrc(h);
	if(username) {
		res = curl_easy_setopt(h, CURLOPT_USERNAME, username);
		if (res != CURLE_OK)
			ebcurl_setError(res, mailbox_url, 1, cerror);
	}

	if(password) {
		res = curl_easy_setopt(h, CURLOPT_PASSWORD, password);
		if (res != CURLE_OK)
			ebcurl_setError(res, mailbox_url, 2, cerror);
	}

	return h;
}

static void get_mailbox_url(const struct MACCOUNT *a)
{
	const char *scheme = "pop3";
	char *url = NULL;
	if (a->inssl)
		scheme = "pop3s";
	if (a->imap)
		scheme = (a->inssl ? "imaps" : "imap");
	createFormattedString(&url,      "%s://%s:%d/", scheme, a->inurl,      a->inport);
	mailbox_url = url;
}

/* reads message into mailstring, it's up to you to free it */
static CURLcode fetchOneMessage(CURL * h, int message_number)
{
	CURLcode res = CURLE_OK;

	res = setCurlURL(h, message_url);
	if (res != CURLE_OK) return res;
	curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, NULL);
	curl_easy_setopt(h, CURLOPT_NOBODY, 0L);
	res = getMailData(h);
	undosOneMessage();
	if (res != CURLE_OK) return res;

/* got the file, save it in unread */
	sprintf(umf_end, "%d", unreadMax + message_number);
	umfd = open(umf, O_WRONLY | O_TEXT | O_CREAT | O_CLOEXEC, MODE_rw);
	if (umfd < 0)
		i_printfExit(MSG_NoCreate, umf);
	if (write(umfd, mailstring, mailstring_l) < mailstring_l)
		i_printfExit(MSG_NoWrite, umf);
	close(umfd);

	return res;
}

static CURLcode deleteOneMessage(CURL * handle)
{
	CURLcode res = curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, "DELE");
	if (res != CURLE_OK)
		return res;
	res = curl_easy_setopt(handle, CURLOPT_NOBODY, 1L);
	if (res != CURLE_OK)
		return res;
	res = getMailData(handle);
	return res;
}

static CURLcode count_messages(CURL * handle, int *message_count)
{
	CURLcode res = setCurlURL(handle, mailbox_url);
	int i, num_messages = 0;
	bool last_nl = true;
	int fl = (ismc ? fetchLimit : cw->imap_l);

	if(fl < 0) fl = -fl;
	if (res != CURLE_OK)
		return res;

	res = getMailData(handle);
	if (res != CURLE_OK)
		return res;

	if (isimap) {
		struct FOLDER *f;
		char inputline[80];
		char *t;

		setFolders(handle);
		if (!n_folders) {
			i_puts(MSG_NoFolders);
imap_done:
/* at this point we should say goodbye to imap and to curl, but on some servers,
 * and under some anomalous situations, it can take over a minute.
 * We don't lose anything by simply dropping the socket.
			curl_easy_cleanup(handle);
 */
			exit(0);
		}

		if(debugLevel > 0) i_puts(MSG_SelectFolder);
input:
		if (!fgets(inputline, sizeof(inputline), stdin))
			goto imap_done;
		stripWhite(inputline);

		if (stringEqual(inputline, "?") || stringEqual(inputline, "h")) {
			i_puts(MSG_SelectFolder);
			goto input;
		}

		if (stringEqual(inputline, "rf")) {
refresh:
			curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, NULL);
			res = getMailData(handle);
			if (res != CURLE_OK)
				goto imap_done;
			setFolders(handle);
			goto input;
		}

		if (stringEqual(inputline, "imask")) {
			if(!active_a->maskon) { i_puts(MSG_NoMask); goto input; }
			active_a->maskactive ^= 1;
			if(debugLevel > 0)
				i_puts(MSG_ImaskOff + active_a->maskactive);
			goto refresh;
		}

		if (stringEqual(inputline, "q")
		|| stringEqual(inputline, "qt")) {
			i_puts(MSG_Quit);
			goto imap_done;
		}

		if (stringEqual(inputline, "db")) {
			printf("%d\n", debugLevel);
			goto input;
		}

		t = inputline;
		if (t[0] == 'd' && t[1] == 'b' && isdigitByte(t[2]) && !t[3]) {
			debugLevel = t[2] - '0';
			curl_easy_setopt(handle, CURLOPT_VERBOSE, (long) (debugLevel >= 4));
			goto input;
		}

		if (stringEqual(inputline, "l")) {
			i_printf(MSG_FetchN, fl);
			goto input;
		}

		if (*t == 'l' && (isspaceByte(t[1]) || t[1] == '=')) {
			setFetchLimit(t + 2);
			fl = fetchLimit;
			if(fl < 0) fl = -fl;
			goto input;
		}

		if (stringEqual(inputline, "e")) {
			setEnvelopeFormat("");
			goto input;
		}

		if (*t == 'e' && (isspaceByte(t[1]) || t[1] == '=')) {
			setEnvelopeFormat(t + 2);
			goto input;
		}

		if (!strncmp(t, "create ", 7)) {
			char *w;
			t += 7;
			stripWhite(t);
			if (!*t)
				goto input;
			createFormattedString(&w, "CREATE \"%s\"", t);
			curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, w);
			res = getMailData(handle);
			free(w);
			nzFree0(mailstring);
			if (res != CURLE_OK) {
				i_printf(MSG_NoCreate2, t, "imap");
				nl();
				goto input;
			}
			goto refresh;
		}

		if (!strncmp(t, "delete ", 7)) {
			char *w;
			t += 7;
			stripWhite(t);
			if (!*t)
				goto input;
			createFormattedString(&w, "DELETE \"%s\"", t);
			curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, w);
			res = getMailData(handle);
			free(w);
			nzFree(mailstring);
			if (res != CURLE_OK) {
				i_printf(MSG_NoAccess, t);
				nl();
				goto input;
			}
			goto refresh;
		}

		if (!strncmp(t, "rename ", 7)) {
			char *u, *w;
			t += 7;
			stripWhite(t);
			if (!*t)
				goto input;
			u = strchr(t, ' ');
			if (!u)
				goto input;
			*u++ = 0;
			stripWhite(u);
			if (!*u)
				goto input;
			createFormattedString(&w, "RENAME \"%s\" \"%s\"", t, u);
			curl_easy_setopt(handle, CURLOPT_CUSTOMREQUEST, w);
			res = getMailData(handle);
			free(w);
			nzFree(mailstring);
			if (res != CURLE_OK) {
				i_printf(MSG_NoAccess, t);
				nl();
				goto input;
			}
			goto refresh;
		}

		f = folderByName(t);
		if (!f)
			goto input;
		examineFolder(handle, f, false);
		scanFolder(handle, f);
		fl = fetchLimit;
		if(fl < 0) fl = -fl;
		goto input;
	}

	for (i = 0; i < mailstring_l; i++) {
		if (mailstring[i] == '\n' || mailstring[i] == '\r') {
			last_nl = true;
			continue;
		}
		if (last_nl && isdigitByte(mailstring[i]))
			num_messages++;
		last_nl = false;
	}

	*message_count = num_messages;
	return CURLE_OK;
}

// Returns number of messages fetched, but if this is imap,
// it doesn't return at all.
int fetchMail(int account)
{
	CURL *h;
	struct MACCOUNT *a = accounts + account - 1;
	const char *login = a->login;
	const char *pass = a->password;
	int nfetch = 0;		/* number of messages actually fetched */
	CURLcode res = CURLE_OK;
	const char *url_for_error;
	int message_count = 0, message_number;

	active_a = a, isimap = a->imap;
	get_mailbox_url(a);
	url_for_error = mailbox_url;

	if (!mailDir)
		i_printfExit(MSG_NoMailDir);
	if (chdir(mailDir))
		i_printfExit(MSG_NoDirChange, mailDir);

	if (!umf) {
		umf = allocMem(strlen(mailUnread) + 12);
		sprintf(umf, "%s/", mailUnread);
		umf_end = umf + strlen(umf);
	}
	unreadBase = 0;
	unreadStats();

	h = newFetchmailHandle(login, pass);
	res = count_messages(h, &message_count);
	if (res != CURLE_OK)
		goto fetchmail_cleanup;
// count_messages does not return on imap

	for (message_number = 1; message_number <= message_count;
	     message_number++) {
		createFormattedString(&message_url, "%s%u", mailbox_url, message_number);
		res = fetchOneMessage(h, message_number);
		if (res != CURLE_OK)
			goto fetchmail_cleanup;
		nfetch++;
		res = deleteOneMessage(h);
		if (res != CURLE_OK)
			goto fetchmail_cleanup;
		nzFree0(message_url);
	}

fetchmail_cleanup:
	if (message_url)
		url_for_error = message_url;
	if (res != CURLE_OK)
		ebcurl_setError(res, url_for_error, 1, cerror);
	curl_easy_cleanup(h);
	nzFree0(message_url);
	nzFree0(mailbox_url);
	nzFree(mailstring);
	mailstring = initString(&mailstring_l);
	return nfetch;
}

/* fetch from all accounts except those with nofetch or imap set */
int fetchAllMail(void)
{
	int i, j;
	const struct MACCOUNT *a, *b;
	int nfetch = 0;

	for (i = 1; i <= maxAccount; ++i) {
		a = accounts + i - 1;
		if (a->nofetch | a->imap)
			continue;

/* don't fetch from an earlier account that has the same host an dlogin */
		for (j = 1; j < i; ++j) {
			b = accounts + j - 1;
			if (!b->nofetch &&
			    stringEqual(a->inurl, b->inurl) &&
			    stringEqual(a->login, b->login))
				break;
		}
		if (j < i)
			continue;

		debugPrint(3, "fetch from %d %s", i, a->inurl);
		nfetch += fetchMail(i);
	}

	return nfetch;
}

static void readReplyInfo(int *major);
static void writeReplyInfo(const char *addstring);

// Scan through read and manage the emails in mailbox/unread. This is from the -m option,
// or -fm7 where account 7 is pop3. This is not imap.
void scanUnreadMail(void)
{
	int nmsgs, m;
	char key;
	bool plain = false;

	if (!isInteractive)
		i_printfExit(MSG_FetchNotBackgnd);
	if (!mailDir)
		i_printfExit(MSG_NoMailDir);
	if (chdir(mailDir))
		i_printfExit(MSG_NoDirChange, mailDir);

	if (!umf) {
		umf = allocMem(strlen(mailUnread) + 12);
		sprintf(umf, "%s/", mailUnread);
		umf_end = umf + strlen(umf);
	}

/* How many mail messages? */
	unreadBase = 0;
	unreadStats();
	nmsgs = unreadCount;
	if (!nmsgs) {
		i_puts(MSG_NoMail);
		exit(0);
	}
	i_printf(MSG_MessagesX, nmsgs);

	for (m = 1; m <= nmsgs; ++m) {
// Now grab the entire message
		unreadStats();
		sprintf(umf_end, "%d", unreadMin);
		if (!fileIntoMemory(umf, &mailstring, &mailstring_l, 0))
			showErrorAbort();
		unreadBase = unreadMin;

		key = presentMail(&plain);
		if(key == 'g') { --m, --unreadBase; continue; }
		if(key == 't') { plain ^= 1; --m, --unreadBase; continue; }
		if (key == 'd')
			unlink(umf);
		plain = false;
	}			// loop over mail messages

	exit(0);
}

// this doesn't print error messages if anything goes wrong; it probably should
// though we do leave stashNumber = -1
static int stashNumber;
static void saveRawMail(const char *buf, int length)
{
	stashNumber = -1;
	if(!mailStash) return; // nowhere to put it

	char *rmf;	// raw mail file
	int rmfh;	// file handle
	int j, k;

/* I want a fairly easy filename, in case I want to go look at the original.
* Not a 30 character message ID that I am forced to cut&paste.
* 4 or 5 digits would be nice.
* So the filename looks like /home/foo/.Trash/rawmail/36921
* I pick the digits randomly.
* Please don't accumulate 100,000 emails before you empty your trash.
* It's good to have a cron job empty the trash early Sunday morning. */

	k = strlen(mailStash);
	rmf = allocMem(k + 12);
// Try 20 times, then give up.
	for (j = 0; j < 20; ++j) {
		int rn = rand() % 100000;	// random number
		sprintf(rmf, "%s/%05d", mailStash, rn);
		if (fileTypeByName(rmf, 0)) continue;
// dump the original mail into the file
		rmfh =     open(rmf,  O_WRONLY | O_TEXT | O_CREAT | O_APPEND | O_CLOEXEC,  MODE_rw);
		if (rmfh < 0)
			break;
		if (write(rmfh, buf, length) <     length) {
			close(rmfh);
			unlink(rmf);
			break;
		}
		close(rmfh);
// written successfully, remember the stash number
		stashNumber = rn;
		break;
	}
}

// this writes from the current window.
// receives a file handle, file is already open.
// It's unix-like, so return size of the write, or -1 for error
static int saveFormattedMail(int fh)
{
	int j, k;
	int fsize = 0;
	for (j = 1; j <= cw->dol; ++j) {
		char *showline = (char *)fetchLine(j, 1);
		int len = pstLength((pst)showline);
		if (write(fh, showline, len) < len) {
			nzFree(showline);
			return -1;
		}
		nzFree(showline);
		fsize += len;
	}

	if (stashNumber >= 0) {
		char addstash[60];
		int minor = rand() % 100000;
		sprintf(addstash, "\nUnformatted %05d.%05d\n", stashNumber, minor);
		k = strlen(addstash);
		if (write(fh, addstash, k) < k)
			return -1;
		fsize += k;
// write the mailInfo data to the mail reply file
		addstash[k - 1] = ':';
		writeReplyInfo(addstash + k - 12);
	}
	return fsize;
}

// assumes lastMailInfo has been created, and is present
static const char*defaultSaveFilename(char *key_p, bool *delflag_p)
{
	const char *redirect = 0;
	if (!passMail)
		redirect = mailRedirect(lastMailInfo->to, lastMailInfo->from, lastMailInfo->reply, lastMailInfo->subject);
	if (redirect) {
		if (!isimap) {
// pop3 client
			*delflag_p = true;
			*key_p = 'w';
// leading - indicates save unformatted
			if (*redirect == '-')
				++redirect, *key_p = 'u';
			if (stringEqual(redirect, "x")) {
				i_printf(MSG_Junk);
				printf("[%s]\n", lastMailInfo->subject);
			} else
				printf("> %s\n", redirect);
		} else {
// imap client or in-buffer
// - is to be ignored here, because you already specified raw or formatted
			if (*redirect == '-') ++redirect;
// discarding is ignored, because you are in control
			if (stringEqual(redirect, "x")) redirect = NULL;
		}
	}
	return redirect;
}

// a mail message is in mailstring, present it to the user
// Return the key that was pressed.
// stop is only meaningful for imap.
static char presentMail(bool *plain)
{
    int j, k;
    const char *redirect = NULL; // send mail elsewhere
    char key = 0;
    const char *atname = NULL; // name of file or attachment
    bool delflag = false; // delete this mail
    bool scanat = false; // scan for attachments
    int displine;
    char exists;
    int fsize; // file size
    int fh;

    if (sessionList[1].lw) cxQuit(1, 2);
    cs = 0;
    cxSwitch(1, false);

    iuReformat(mailstring, mailstring_l, &mailu8, &mailu8_l);
    if (mailu8) {
        if (!addTextToBuffer((pst) mailu8, mailu8_l, 0, false))
            showErrorAbort();
    } else {
        if (!addTextToBuffer((pst) mailstring, mailstring_l, 0, false))
            showErrorAbort();
    }

    browseCurrentBuffer(NULL, *plain);

    redirect = defaultSaveFilename(&key, &delflag);

// display the next page of mail and get a command from the keyboard
    displine = 1;
paging:
    if (!delflag && !postkey) { // show next page
        if (displine <= cw->dol) {
            for (j = 0; j < 20 && displine <= cw->dol;
              j += isInteractive, ++displine) {
                char *showline = (char *)fetchLine(displine, 1);
                k = pstLength((pst) showline);
                showline[--k] = 0;
                printf("%s\n", showline);
                nzFree(showline);
            }
        }
    }

// get key command from user
key_command:
    if (delflag) goto writeMail;

    if(postkey) {
        key = postkey, postkey = 0;
    } else {
// interactive prompt depends on whether there is more text or not
        if(isInteractive) printf("%c ", displine > cw->dol ? '?' : '*');
        fflush(stdout);
        key = getLetter((isimap ? "qvbfh? gtnprRwWuUasdm" : "qh? gtnwud"));
        printf("\b");
        if(isInteractive) printf("\b\b");
        fflush(stdout);
    }

    switch (key) {
    case 'q':
        i_puts(MSG_Quit);
        exit(0);

    case 'n':
        i_puts(MSG_Next);
        goto afterinput;

    case 'g':
        i_puts(MSG_Restart);
        goto afterinput;

    case 't':
        i_puts(MSG_Restart);
        *plain ^= 1;
        key = 'g';
        goto afterinput;

    case 'p':
        i_puts(MSG_Previous);
        goto afterinput;

    case 's':
    case 'm':
    case 'v':
    case 'f':
    case 'b':
    case 'r':
    case 'R':
        goto afterinput;

    case 'd':
        if (!isimap)
            i_puts(MSG_Delete);
        delflag = true;
        goto afterinput;

    case ' ':
        if (displine > cw->dol)
            i_puts(MSG_EndMessage);
        goto paging;

    case '?':
    case 'h':
        i_puts(isimap ? MSG_ImapReadHelp : MSG_MailHelp);
        goto key_command;

    case 'a':
        key = 'w'; // this will scan attachments
        scanat = true;

    case 'w':
    case 'W':
    case 'u':
    case 'U':
        break;

    default:
        i_puts(MSG_NYI);
        goto key_command;
    } // switch

// At this point we're saving the mail somewhere.
writeMail:
    if (!isimap || isupperByte(key))
        delflag = true;
    atname = 0;
    if (!isimap)
        atname = redirect;

    if (scanat) goto attachOnly;

saveMail:
    if (!atname) {
        atname = getFileName(MSG_FileName, redirect, false, false, 0);
        if(!isInteractive) puts(atname);
    }
    if (stringEqual(atname, "x")) {
        // in case you didn't really want to junk this email
        saveRawMail(mailstring, mailstring_l);
        goto afterinput;
    }

    exists = fileTypeByName(atname, 0);
    fh = open(atname, O_WRONLY | O_TEXT | O_CREAT | O_APPEND | O_CLOEXEC, MODE_rw);
    if (fh < 0) {
        i_printf(MSG_NoCreate, atname);
        atname = 0;
        goto saveMail;
    }
    if (exists)
        write(fh, "======================================================================\n", 71);
    if (key == 'u' || key == 'U') {
        if (write(fh, mailstring, mailstring_l) < mailstring_l) {
badsave:
            i_printf(MSG_NoWrite, atname);
            close(fh);
            atname = 0;
            goto saveMail;
        }
        close(fh);
        fsize = mailstring_l;
    } else {

// key = w, write the file and save the original unformatted
        saveRawMail(mailstring, mailstring_l);
        fsize = saveFormattedMail(fh);
        if(fsize < 0) goto badsave;
        close(fh);

attachOnly:
        if (nattach)
            writeAttachments(lastMailInfo);
        else if (scanat)
            i_puts(MSG_NoAttachments);
    } // unformat or format

    if (scanat) goto afterinput;
// print "mail saved" message
    i_printf(MSG_MailSaved, fsize);
    if (exists) i_printf(MSG_Appended);
    nl();

afterinput:
    nzFree0(mailstring);
    nzFree0(mailu8);

    if (delflag) return 'd';
    return strchr("smvbfpgrRuwa", key) ? key : 'n';
}

/* Here are the common keywords for mail header lines.
 * These are in alphabetical order, so you can stick more in as you find them.
 * The more words we have, the more accurate the test. */
static const char *const mhwords[] = {
	"action:",
	"arrival-date:",
	"bcc:",
	"cc:",
	"content-transfer-encoding:",
	"content-type:",
	"date:",
	"delivered-to:",
	"errors-to:",
	"final-recipient:",
	"from:",
	"importance:",
	"last-attempt-date:",
	"list-id:",
	"mailing-list:",
	"message-id:",
	"mime-version:",
	"precedence:",
	"received:",
	"remote-mta:",
	"reply-to:",
	"reporting-mta:",
	"return-path:",
	"sender:",
	"sent:",
	"status:",
	"subject:",
	"to:",
	"user-agent:",
	"x-beenthere:",
	"x-comment:",
	"x-loop:",
	"x-mailer:",
	"x-mailman-version:",
	"x-mdaemon-deliver-to:",
	"x-mdremoteip:",
	"x-mimeole:",
	"x-ms-tnef-correlator:",
	"x-msmail-priority:",
	"x-originating-ip:",
	"x-priority:",
	"x-return-path:",
	"X-Spam-Checker-Version:",
	"x-spam-level:",
	"x-spam-msg-id:",
	"X-SPAM-Msg-Sniffer-Result:",
	"x-spam-processed:",
	"x-spam-status:",
	"x-uidl:",
	0
};

/* Before we render a mail message, let's make sure it looks like email.
 * This is similar to htmlTest() in html.c. */
bool emailTest(void)
{
	int i, j, k, n;

/* This is a very simple test - hopefully not too simple.
 * The first 20 non-indented lines have to look like mail header lines,
 * with at least half the keywords recognized. */
	for (i = 1, j = k = 0; i <= cw->dol && j < 20; ++i) {
		char *q;
		char *p = (char *)fetchLine(i, -1);
		char first = *p;
		if (first == '\n' || (first == '\r' && p[1] == '\n'))
			break;
		if (first == ' ' || first == '\t')
			continue;
		++j;		/* nonindented line */
		for (q = p; isalnumByte(*q) || *q == '_' || *q == '-'; ++q) ;
		if (q == p)
			continue;
		if (*q++ != ':')
			continue;
/* X-Whatever is a mail header word */
		if (q - p >= 8 && p[1] == '-' && toupper(p[0]) == 'X') {
			++k;
		} else {
			for (n = 0; mhwords[n]; ++n)
				if (memEqualCI(mhwords[n], p, q - p))
					break;
			if (mhwords[n])
				++k;
		}
		if (k >= 4 && k * 2 >= j)
			return true;
	}			/* loop over lines */

	return false;
}

void mail64Error(int err)
{
	switch (err) {
	case BAD_BASE64_DECODE:
		runningError(MSG_AttBad64);
		break;
	case EXTRA_CHARS_BASE64_DECODE:
		runningError(MSG_AttAfterChars);
		break;
	}			/* switch on error code */
}

static void unpackQP(struct MHINFO *w)
{
	char c, d, *q, *r;
	for (q = r = w->start; q < w->end; ++q) {
		c = *q;
		if (c != '=') { *r++ = c; continue; }
		c = *++q;
		if (c == '\n')
			continue;
		d = q[1];
		if (isxdigit(c) && isxdigit(d)) {
			d = fromHex(c, d);
			if (d == 0)
				d = ' ';
			*r++ = d;
			++q;
			continue;
		}
		--q;
		*r++ = '=';
	}
	w->end = r;
	*r = 0;
}

/* Look for the name of the attachment and boundary */
static void ctExtras(struct MHINFO *w, const char *s, const char *t)
{
	char quote;
	const char *q, *al, *ar;

	if (w->ct < CT_MULTI) {
// look for name= or filename=
		quote = 0;
		for (q = s + 1; q < t; ++q) {
			if (isalnumByte(q[-1])) continue;
// could be name= or filename=
			if (memEqualCI(q, "file", 4)) q += 4;
			if (!memEqualCI(q, "name", 4)) continue;
			q += 4;
			while(*q == ' ') ++q;
			if(*q != '=') continue;
			++q;
			while(*q == ' ') ++q;
			if (*q == '"') {
				quote = *q;
				++q;
			}
			for (al = q; q < t; ++q) {
				if (*q == '"')
					break;
				if (quote)
					continue;
				if (strchr(",; \t", *q))
					break;
			}
			ar = q;
			if (ar - al >= MHLINE)
				ar = al + MHLINE - 1;
			strncpy(w->cfn, al, ar - al);
// filename coulde be encoded
			char *e = w->cfn + (ar - al);
			isoDecode(w->cfn, &e);
			*e = 0;
// for security reasons, don't allow an absolute path, or even relative path
// away from the current directory or the download directory.
// tr / _    this seems to be what other clients do.
			for(e = w->cfn; *e; ++e)
				if(*e == '/')
					*e = '_';
			break;
		}
	}

	if (w->ct >= CT_MULTI) {
// look for boundary=
		quote = 0;
		for (q = s + 1; q < t; ++q) {
			if (isalnumByte(q[-1])) continue;
			if (!memEqualCI(q, "boundary", 8)) continue;
			q += 8;
			while(*q == ' ') ++q;
			if(*q != '=') continue;
			++q;
			while(*q == ' ') ++q;
			if (*q == '"') {
				quote = *q;
				++q;
			}
			for (al = q; q < t; ++q) {
				if (*q == '"')
					break;
				if (quote)
					continue;
				if (strchr(",; \t", *q))
					break;
			}
			ar = q;
			w->boundlen = ar - al;
			w->boundary = pullString1(al, ar);
			break;
		}
	}			// multi or alt
}

static void isoDecode(char *vl, char **vrp)
{
	char *vr = *vrp;
//	char *z = pullString1(vl,vr); printf("iso<%s>\n", z); nzFree(z);
	char *start, *end;	/* section being decoded */
	char *s, *t, c, d, code;
	int len;
	uchar val, leftover, mod;
	bool byteExpand = false;

	start = vl;
restart:
	start = strstr(start, "=?");
	if (!start || start >= vr)
		goto finish;
	start += 2;
	if (!memEqualCI(start, "iso-", 4) &&
	    !memEqualCI(start, "us-ascii", 8) &&
	    !memEqualCI(start, "utf-", 4) &&
	    !memEqualCI(start, "utf8", 4) &&
	    !memEqualCI(start, "cp1252", 6) &&
	    !memEqualCI(start, "gb", 2) && !memEqualCI(start, "windows-", 8))
		goto restart;
	if(strchr("wW", *start)) byteExpand = true;
	s = strchr(start, '?');
	if (!s || s > vr - 5 || s[2] != '?')
		goto restart;
	code = s[1];
	code = toupper(code);
	if (code != 'Q' && code != 'B')
		goto restart;
	s += 3;
	end = strstr(s, "?=");
	if (!end || end > vr - 2)
		goto restart;

	t = start - 2;

	if (code == 'Q') {
		while (s < end) {
			c = *s++;
			if (c == '_') c = ' ';
			if (c == '=') {
				c = *s;
				d = s[1];
				if (isxdigit(c) && isxdigit(d)) {
					d = fromHex(c, d);
					if(!byteExpand || !(d&0x80)) {
						*t++ = d;
					} else {
// convert to utf8
						*t++ = (((d>>6) & 3) | 0xc0);
						*t++ = ((d&0x3f) | 0x80);
					}
					s += 2;
					continue;
				}
				c = '=';
			}
			*t++ = c;
		}
		goto copy;
	}

/* base64 */
	mod = 0;
	for (; s < end; ++s) {
		c = *s;
		if (isspaceByte(c))
			continue;
		if (c == '=')
			continue;
		val = base64Bits(c);
		if (val & 64)
			val = 0;	/* ignore errors here */
		if (mod == 0) {
			leftover = val << 2;
		} else if (mod == 1) {
			*t++ = (leftover | (val >> 4));
			leftover = val << 4;
		} else if (mod == 2) {
			*t++ = (leftover | (val >> 2));
			leftover = val << 6;
		} else {
			*t++ = (leftover | val);
		}
		++mod;
		mod &= 3;
	}

copy:
	s += 2;
	start = t;
	len = vr - s;
	if (len)
		memmove(t, s, len);
	vr = t + len;
// remove spaces between blocks
	for(t = start; t < vr; ++t) {
		if(!isspaceByte(*t)) break;
	}
	if(t > start && (t == vr || (t[0] == '=' && t[1] == '?'))) {
		len = vr - t;
		memmove(start, t, len);
		vr = start + len;
	}
	goto restart;

finish:
	for (s = vl; s < vr; ++s) {
		c = *s;
		if (c == 0 || isspace(c))
			*s = ' ';
	}

	*vrp = vr;
}

/* mail header reformat, to/from utf8 */
static void mhReformat(char *line)
{
	char *tbuf;
	int tlen = strlen(line);
	iuReformat(line, tlen, &tbuf, &tlen);
	if (!tbuf)
		return;
	if (tlen >= MHLINE)
		tbuf[MHLINE - 1] = 0;
	strcpy(line, tbuf);
	nzFree(tbuf);
}

static void extractLessGreater(char *s)
{
	char *vl, *vr;
	vl = strchr(s, '<');
	vr = strchr(s, '>');
	if (vl && vr && vl < vr) {
		*vr = 0;
		strmove(s, vl + 1);
	}
}

/* Now that we know it's mail, see what information we can
 * glean from the headers.
 * Returns a pointer to an allocated MHINFO structure.
 * This routine is recursive. */
static struct MHINFO *headerGlean(char *start, char *end, bool top)
{
    char *s, *t, *q;
    char *vl, *vr; // value left and value right
    char *pretext;
    struct MHINFO *w;
    int j;

    w = allocZeroMem(sizeof(struct MHINFO));
// defaults
    initList(&w->components);
    w->ct = CT_OTHER;
// email sometimes has no content-type and no components - treat it as text.
    if(top) w->ct = CT_TEXT;
    w->ce = CE_8BIT;
    w->andOthers = false;
    w->tolist = initString(&w->tolen);
    w->cclist = initString(&w->cclen);
    w->start = start, w->end = end;

// join lines together
    for(s = t = start; s < end; ++s) {
        if(*s == '\n') {
            if(s == end - 1 || s[1] == '\n') break;
            if(s[1] == ' ' || s[1] == '\t') continue;
        }
        *t++ = *s;
    }

// I don't know what to do with the gap.
    while(t < s)
        *t++ = '\n';

// step through the header lines
    for (s = start; s < end; s = t + 1) {
        char quote;
        t = strchr(s, '\n');
        if (!t) t = end - 1; // should not happen
        if (t == s) break; // empty line, end of headers

// find the lead word
        for (q = s; isalnumByte(*q) || *q == '_' || *q == '-'; ++q) ;
        if (q == s) continue; // should not happen
        if (*q++ != ':') continue; // should not happen
        for (vl = q; *vl == ' ' || *vl == '\t'; ++vl) ;
        for (vr = t; vr > vl && (vr[-1] == ' ' || vr[-1] == '\t'); --vr) ;
        if (vr == vl) continue; // empty

// This is sort of a switch statement on the word
        if (memEqualCI(s, "subject:", q - s)) {
            if (w->subject[0]) continue;
// get rid of forward/reply prefixes
            for (q = vl; q < vr; ++q) {
                static const char *const prefix[] = {
                  "re", "sv", "fwd", 0
                };
                if (!isalphaByte(*q)) continue;
                if (q > vl && isalnumByte(q[-1])) continue;
                for (j = 0; prefix[j]; ++j)
                    if (memEqualCI(q, prefix[j], strlen(prefix[j]))) break;
                if (!prefix[j]) continue;
                j = strlen(prefix[j]);
                if (!strchr(":-,;", q[j])) continue;
                ++j;
                while (q + j < vr && q[j] == ' ') ++j;
                memmove(q, q + j, vr - q - j);
                vr -= j;
                --q; // try again
            }
// is it too long?
// Should print out an error or something.
            if (vr - vl > MHLINE - 1)
                vr = vl + MHLINE - 1;
            strncpy(w->subject, vl, vr - vl);
            mhReformat((vl = w->subject));
            vr = vl + strlen(vl);
            isoDecode(vl, &vr);
            *vr = 0;
            continue;
        }

        if (memEqualCI(s, "reply-to:", q - s)) {
            if (w->reply[0]) continue;
            if (vr - vl > MHLINE - 1)
                vr = vl + MHLINE - 1;
            strncpy(w->reply, vl, vr - vl);
            continue;
        }

        if (memEqualCI(s, "message-id:", q - s)) {
            if (w->mid[0]) continue;
            if (vr - vl > MHLINE - 1)
                vr = vl + MHLINE - 1;
            strncpy(w->mid, vl, vr - vl);
            continue;
        }

        if (memEqualCI(s, "references:", q - s)) {
            if (w->ref[0]) continue;
            if (vr - vl > MHLINE - 1)
                vr = vl + MHLINE - 1;
            strncpy(w->ref, vl, vr - vl);
            continue;
        }

        if (memEqualCI(s, "from:", q - s)) {
            if (w->from[0]) continue;
            if (vr - vl > MHLINE - 1)
                vr = vl + MHLINE - 1;
            isoDecode(vl, &vr);
            strncpy(w->from, vl, vr - vl);
            mhReformat(w->from);
            continue;
        }

        if (memEqualCI(s, "date:", q - s)
        || memEqualCI(s, "sent:", q - s)) {
            if (w->date[0]) continue;
// don't need the weekday, seconds, or timezone
            if (vr - vl > 5 &&
              isalphaByte(vl[0]) && isalphaByte(vl[1])
              && isalphaByte(vl[2]) && vl[3] == ','
              && vl[4] == ' ')
                vl += 5;
            if (vr - vl > MHLINE - 1) // should not happen
                vr = vl + MHLINE - 1;
            strncpy(w->date, vl, vr - vl);
            q = strrchr(w->date, ':');
            if (q) *q = 0;
            continue;
        }

        if (memEqualCI(s, "to:", q - s)) {
            if (w->tolen) stringAndChar(&w->tolist, &w->tolen, ',');
            stringAndBytes(&w->tolist, &w->tolen, q, vr - q);
            if (w->to[0]) continue;
            if (vr - vl > MHLINE - 1)
                vr = vl + MHLINE - 1;
            strncpy(w->to, vl, vr - vl);
// Only retain the first recipient
            quote = 0;
            for (q = w->to; *q; ++q) {
                if (*q == ',' && !quote) {
                    w->andOthers = true;
                    break;
                }
                if (*q == '"') {
                    if (!quote) quote = *q;
                    else if (quote == *q) quote = 0;
                    continue;
                }
                if (*q == '<') {
                    if (!quote) quote = *q;
                    continue;
                }
                if (*q == '>') {
                    if (quote == '<') quote = 0;
                    continue;
                }
            }
            *q = 0; // cut it off at the comma
            continue;
        }

        if (memEqualCI(s, "cc:", q - s)) {
            if (w->cclen) stringAndChar(&w->cclist, &w->cclen, ',');
            stringAndBytes(&w->cclist, &w->cclen, q, vr - q);
            w->andOthers = true;
            continue;
        }

        if (memEqualCI(s, "content-type:", q - s)) {
            if (memEqualCI(vl, "application/pgp-signature", 25))
                w->pgp = true;
            if (memEqualCI(vl, "text", 4))
                w->ct = CT_RICH;
            if (memEqualCI(vl, "text/html", 9))
                w->ct = CT_HTML;
            if (memEqualCI(vl, "text/plain", 10))
                w->ct = CT_TEXT;
            if (memEqualCI(vl, "application", 11))
                w->ct = CT_APPLIC;
            if (memEqualCI(vl, "multipart", 9))
                w->ct = CT_MULTI;
            if (memEqualCI(vl, "multipart/alternative", 21))
                w->ct = CT_ALT;
            if (memEqualCI(vl, "multipart/related", 17))
                w->ct = CT_ALT;

            ctExtras(w, s, t);
            continue;
        }

        if (memEqualCI(s, "content-disposition:", q - s)) {
            if (memEqualCI(vl, "attachment", 10)) {
                w->dispat = true;
                ctExtras(w, s, t);
            }
            continue;
        }

        if (memEqualCI(s, "content-transfer-encoding:", q - s)) {
            if (memEqualCI(vl, "quoted-printable", 16))
                w->ce = CE_QP;
            if (memEqualCI(vl, "7bit", 4))
                w->ce = CE_7BIT;
            if (memEqualCI(vl, "8bit", 4))
                w->ce = CE_8BIT;
            if (memEqualCI(vl, "base64", 6))
                w->ce = CE_64;
            continue;
        }

    } // loop over lines

// make sure there's room for a final nl
    stringAndChar(&w->tolist, &w->tolen, ' ');
    stringAndChar(&w->cclist, &w->cclen, ' ');
    extractEmailAddresses(w->tolist);
    extractEmailAddresses(w->cclist);

    w->start = start = s + 1;

// Fix up reply and from lines.
// From should be the name, reply the address.
    if (!w->from[0])
        strcpy(w->from, w->reply);
    if (!w->reply[0])
        strcpy(w->reply, w->from);
    if (w->from[0] == '"') {
        strmove(w->from, w->from + 1);
        q = strchr(w->from, '"');
        if (q) *q = 0;
    }
    vl = strchr(w->from, '<');
    vr = strchr(w->from, '>');
    if (vl && vr && vl < vr) {
        while (vl > w->from && vl[-1] == ' ')
            --vl;
        *vl = 0;
    }
    extractLessGreater(w->reply);
// get rid of (name) comment
    vl = strchr(w->reply, '(');
    vr = strchr(w->reply, ')');
    if (vl && vr && vl < vr) {
        while (vl > w->reply && vl[-1] == ' ') --vl;
        *vl = 0;
    }
// no @ means it's not an email address
    if (!strchr(w->reply, '@'))
        w->reply[0] = 0;
    if (stringEqual(w->reply, w->from))
        w->from[0] = 0;
    extractLessGreater(w->to);
    extractLessGreater(w->mid);
    extractLessGreater(w->ref);

    cutDuplicateEmails(w->tolist, w->cclist, w->reply);
    if (debugLevel >= 5) {
        puts("mail header analyzed");
        printf("subject: %s\n", w->subject);
        printf("from: %s\n", w->from);
        printf("date: %s\n", w->date);
        printf("reply: %s\n", w->reply);
        printf("to: %s\n", w->to);
        printf("tolist: %s\n", w->tolist);
        printf("cclist: %s\n", w->cclist);
        printf("reference: %s\n", w->ref);
        printf("message: %s\n", w->mid);
        printf("boundary: %d|%s\n", w->boundlen, w->boundary);
        printf("filename: %s\n", w->cfn);
        printf("length %d\n", (int)(w->end - w->start));
        printf("content %d/%d/%d\n", w->ct, w->ce, w->dispat);
    }

// look for line of equals separating successive emails in the same file.
// Yeah, a false positive is possible here.
// Fortunately, most emails, even those generated by edbrowse, are multipart,
// and won't fall into this code.
    if(top && w->ct < CT_MULTI) {
        t = strstr(w->start, "\n======================================================================\n");
        if(t && t < w->end) w->end = t + 1;
    }

    if (w->ce == CE_QP)
        unpackQP(w);
    if (w->ce == CE_64) {
        w->error64 = base64Decode(w->start, &w->end);
        if (w->error64 != GOOD_BASE64_DECODE)
            mail64Error(w->error64);
    }
    if(w->ct < CT_MULTI &&
    (w->dispat || w->ct == CT_OTHER || w->ct == CT_APPLIC)) {
        w->doAttach = true, ++nattach;
        if(*(q = w->cfn)) { // name present
            if (stringEqual(q, "winmail.dat")) {
                w->atimage = true, ++nimages;
            } else if ((q = strrchr(q, '.'))) {
                static const char *const imagelist[] = {
                  "gif", "jpg", "tif", "bmp", "asc",
                  "png", "jpeg", 0
                };
// the asc isn't an image, it's a signature card.
// Similarly for the winmail.dat
                if (stringInListCI(imagelist, q + 1) >= 0)
                    w->atimage = true, ++nimages;
            }
            if (!w->atimage && nattach == nimages + 1)
                firstAttach = w->cfn;
        }
        debugPrint(5, "attach %d%s", nattach, (w->atimage ? "i" : ""));
        return w;
    }

// loop over the mime components
    if (w->ct >= CT_MULTI) {
        char *lastbound = 0;
        bool endmode = false;
        struct MHINFO *child;
// We really need the -1 here, because sometimes the boundary will
// be the very first thing in the message body.
        pretext = s = w->start - 1;
        while (!endmode && (t = strstr(s, "\n--")) && t < end) {
            if (memcmp(t + 3, w->boundary, w->boundlen)) {
                s = t + 3;
                continue;
            }
            q = t + 3 + w->boundlen;
            while (*q == '-')
                endmode = true, ++q;
            if (*q == '\n') ++q;
            debugPrint(5, "boundary found at offset %d", t - w->start);
            if (!lastbound) {
                while(pretext < t && isspace(*pretext)) ++pretext;
                if(pretext < t) {
                    w->pretext = pullString1(pretext, t);
                    debugPrint(5, "pretext length %d", t - pretext);
                    debugPrint(6, "%s", w->pretext);
// 99% of the time it's just a MIME format message, which means nothing.
// Including the mail that edbrowse sends out - see sendmail.c.
                    if(strlen(w->pretext) < 150 &&
                    strstr(w->pretext, "MIME")) {
                        debugPrint(5, "pretext deleted");
                        nzFree0(w->pretext);
                    }
                }
            } else {
                child = headerGlean(lastbound, t, false);
                addToListBack(&w->components, child);
            }
            s = lastbound = q;
        }
        if(!endmode) {
// Oops, final boundary was not found
            i_printf(MSG_PartBoundary);
            if(!ismc || debugLevel >= 3)
                printf("boundary=%s\n", w->boundary);
            if (lastbound) {
                child = headerGlean(lastbound, w->end, false);
                addToListBack(&w->components, child);
            }
        }
        w->start = w->end = 0;
        return w;
    }

// Any additional processing of the text, from start to end, can go here.
// Remove leading blank lines or lines with useless words
    for (s = start; s < end; s = t + 1) {
        t = strchr(s, '\n');
        if (!t || t > end) t = end;
        vl = s, vr = t;
        if (vr - vl >= 4 && memEqualCI(vr - 4, "<br>", 4)) vr -= 4;
        while (vl < vr) {
            if (isalnumByte(*vl)) break;
            ++vl;
        }
        while (vl < vr) {
            if (isalnumByte(vr[-1])) break;
            --vr;
        }
        if (vl == vr) continue; // empty
        if (memEqualCI(vl, "forwarded message", vr - vl)) continue;
        if (memEqualCI(vl, "original message", vr - vl)) continue;
        break; // something real
    }
// s could be end + 1
    if(s > w->end) s = w->end;
    w->start = start = s;

    return w;
}

// Generate all the header lines: subject, from, reply...
// This string is allocated.
static char *headerShow(struct MHINFO *w, bool top)
{
    char *buf;
    int buf_l;
    static char lastsubject[MHLINE];
    char *s, *e;
    bool lines = false;
    buf = initString(&buf_l);

    if (!(w->subject[0] | w->from[0] | w->reply[0]))
        return buf;

    if (!top) {
        stringAndString(&buf, &buf_l, "Message");
        lines = true;
        if (w->from[0]) {
            stringAndString(&buf, &buf_l, " from ");
            stringAndString(&buf, &buf_l, w->from);
        }
        if (w->subject[0]) {
            if (stringEqual(w->subject, lastsubject)) {
                stringAndString(&buf, &buf_l, " with the same subject");
            } else {
                stringAndString(&buf, &buf_l, " with subject: ");
                stringAndString(&buf, &buf_l, w->subject);
            }
        } else
            stringAndString(&buf, &buf_l, " with no subject");
        if (mailShowsHtml) {
            e = htmlEscape(buf);
            nzFree(buf);
            buf = initString(&buf_l);
            stringAndString(&buf, &buf_l, e);
            nzFree(e);
        }
        // need a dot at the end
        s = buf + buf_l;
        if (isalnumByte(s[-1]))
            stringAndChar(&buf, &buf_l, '.');
        stringAndString(&buf, &buf_l, mailShowsHtml ? "\n<br>" : "\n");
        if (w->date[0]) {
            stringAndString(&buf, &buf_l, "Sent ");
            stringAndString(&buf, &buf_l, w->date);
        }
        if (w->reply[0]) {
            if (!w->date[0])
                stringAndString(&buf, &buf_l, "From ");
            else
                stringAndString(&buf, &buf_l, " from ");
            stringAndString(&buf, &buf_l, w->reply);
        }
        if (w->date[0] | w->reply[0]) { // second line
            stringAndString(&buf, &buf_l, "\n");
        }
    } else {

// This is at the top of the file
        if (w->subject[0]) {
            e = w->subject;
            if(mailShowsHtml) {
                e = htmlEscape(e);
                // the <pre nowspc keeps the subject on one line
                stringAndString(&buf, &buf_l, "<pre nowspc>");
            }
            stringAndString(&buf, &buf_l, "Subject: ");
            stringAndString(&buf, &buf_l, e);
            if(mailShowsHtml)
                stringAndString(&buf, &buf_l,  "</pre>");
            stringAndChar(&buf, &buf_l, '\n');
            if(mailShowsHtml) {
                stringAndString(&buf, &buf_l, "<title>Email: ");
                stringAndString(&buf, &buf_l, e);
                stringAndString(&buf, &buf_l, "</title>");
                nzFree(e);
            }
            lines = true;
        }

// do we have to escape from or reply lines?
        if (w->from[0]) {
            if (lines & mailShowsHtml)
                stringAndString(&buf, &buf_l, "<br>");
            lines = true;
// it's very rare for a from line to break; you have to have a small fll value.
            if(mailShowsHtml) stringAndString(&buf, &buf_l, "<pre nowspc>");
            stringAndString(&buf, &buf_l, "From ");
            stringAndString(&buf, &buf_l, w->from);
            if(mailShowsHtml) stringAndString(&buf, &buf_l, "</pre>");
            stringAndString(&buf, &buf_l, "\n");
        }
        if (w->reply[0]) {
            if (lines & mailShowsHtml)
                stringAndString(&buf, &buf_l, "<br>");
            lines = true;
            stringAndString(&buf, &buf_l, "Reply to ");
            stringAndString(&buf, &buf_l, w->reply);
            stringAndString(&buf, &buf_l, "\n");
        }
        if (w->date[0] && !ismc) {
            if (lines & mailShowsHtml)
                stringAndString(&buf, &buf_l, "<br>");
            lines = true;
            stringAndString(&buf, &buf_l, "Mail sent ");
            stringAndString(&buf, &buf_l, w->date);
            stringAndString(&buf, &buf_l, "\n");
        }
        if (w->to[0] && !ismc) {
            if (lines & mailShowsHtml)
                stringAndString(&buf, &buf_l, "<br>");
            lines = true;
            stringAndString(&buf, &buf_l, "To ");
            stringAndString(&buf, &buf_l, w->to);
            if (w->andOthers)
                stringAndString(&buf, &buf_l, " and others");
            stringAndString(&buf, &buf_l, "\n");
        }
        if (nattach && !ismc) {
            char atbuf[23];
            if (lines & mailShowsHtml)
                stringAndString(&buf, &buf_l, "<br>");
            lines = true;
            if (nimages) {
                sprintf(atbuf, "%d images", nimages);
                if (nimages == 1)
                    strcpy(atbuf, "1 image");
                stringAndString(&buf, &buf_l, atbuf);
                if (nattach > nimages)
                    stringAndString(&buf, &buf_l, " + ");
            }
            if (nattach == nimages + 1) {
                stringAndString(&buf, &buf_l, "1 attachment");
                if (firstAttach && firstAttach[0]) {
                    stringAndString(&buf, &buf_l, " ");
                    stringAndString(&buf, &buf_l, firstAttach);
                }
            }
            if (nattach > nimages + 1) {
                sprintf(atbuf, "%d attachments",
                    nattach - nimages);
                stringAndString(&buf, &buf_l, atbuf);
            }
            stringAndString(&buf, &buf_l, "\n");
        }
    }

    if (lines)
        stringAndString(&buf, &buf_l, mailShowsHtml ? "<P>\n" : "\n");
    strcpy(lastsubject, w->subject);
    return buf;
}

// Depth first search thorugh mime components, looking for type,
// and preferably type matching what you are looking for, plain or html.
static int mailTextType(struct MHINFO *w)
{
	struct MHINFO *v;
	int texttype = CT_OTHER, rc;

	if (w->doAttach)
		return CT_OTHER;

// jump right into the hard part, multi/alt
	if (w->ct >= CT_MULTI) {
		foreach(v, w->components) {
			rc = mailTextType(v);
			if(!rc) continue;
			if(!texttype) { texttype = rc; continue; }
			if(rc == texttype) continue;
			if(preferPlain ^ (rc == CT_HTML)) texttype = rc;
		}
		return texttype;
	}

	// If there is no text, return nothing
	if (w->start == w->end)
		return CT_OTHER;
// I don't know if this is right, but I override the type,
// and make it html if we start out with <html>
	if (memEqualCI(w->start, "<html>", 6))
		return CT_HTML;
	return w->ct;
}

static void formatMail(struct MHINFO *w, bool top)
{
    struct MHINFO *v;
    int ct = w->ct;
    int j, best, newlen;
    char *start, *end, *headerline;
    char endc;

// This use to be a test for attachment, but I got text messages
// from a friend where the text was in an attachment.
// So now I fold it into the display if it is plain text not encoded.
    if (w->doAttach) {
        if(w->ct != CT_TEXT || w->ce > CE_8BIT)
            return;
        stringAndString(&fm, &fm_l, mailShowsHtml ? "Attachment:<br>\n" : "Attachment:\n");
    }

    debugPrint(5, "format mail content %d subject %s", ct,    w->subject);
    headerline = headerShow(w, top);
    stringAndString(&fm, &fm_l, headerline);
    nzFree(headerline);

    if(top && nattach && mailShowsHtml) {
        imapLines = initString(&iml_l);
        linkAttachments(w);
        stringAndString(&fm, &fm_l, imapLines);
        nzFree0(imapLines);
        stringAndString(&fm, &fm_l, "<p>");
    }

// special code when you want plain text, and we believe that text
// appears outside of any of the mime components.
// We've only seen this once, so far, in the wild.
    if(top && mailIsHtml && preferPlain && w->pretext) {
        start = w->pretext;
        end = start + strlen(start);
// this is not html, so reformat it
        breakLineSetup();
        if (breakLine(start, end - start, &newlen)) {
            start = breakLineResult;
            end = start + newlen;
        }
        if (mailShowsHtml) {
            stringAndString(&fm, &fm_l, "<!-- text section converted to html -->\n<forceBody/><pre>\n ");
            // This null termination is only needed if breakLine fails.
            endc = *end;
            *end = 0;
            char *e = htmlEscape(start);
            stringAndString(&fm, &fm_l, e);
            nzFree(e);
            *end = endc;
            stringAndString(&fm, &fm_l, "</pre>\n");
        } else {
            stringAndBytes(&fm, &fm_l, start, end - start);
        }
        return;
    }

    if (ct < CT_MULTI) {
        start = w->start;
        end = w->end;
        // If mail is not in html, reformat it
        if (start < end) {
            if (ct == CT_TEXT) {
//              char *z = pullString1(start, end); printf("%s", z); nzFree(z);
                breakLineSetup();
                if (breakLine(start, end - start, &newlen)) {
                    start = breakLineResult;
                    end = start + newlen;
                }
            }
            if (mailShowsHtml && ct == CT_TEXT) {
                stringAndString(&fm, &fm_l, "<!-- text section converted to html -->\n<forceBody/><pre>\n ");
                // This null termination is only needed if breakLine fails.
                endc = *end;
                *end = 0;
                char *e = htmlEscape(start);
                stringAndString(&fm, &fm_l, e);
                nzFree(e);
                *end = endc;
                stringAndString(&fm, &fm_l, "</pre>\n");
            } else {
// shoveling text into text or html into html, don't change anything
                stringAndBytes(&fm, &fm_l, start, end - start);
            }
        } // text present

        // There could be a mail message inline
        foreach(v, w->components) {
            if (end > start)
                stringAndString(&fm, &fm_l,
                        mailShowsHtml ? "<P>\n" : "\n");
            formatMail(v, false);
        }

        return;
    }

// alternate presentations, pick the best one.
// Even if it is generically multipart, I go down this path,
// cause I don't know what to do.
// I can't present plain components if we are in html mode,
// nor html components in plain text mode.
// This algorithm isn't right, at many levels, but seems to work for
// virtually every email out there.
    best = j = 0;
    foreach(v, w->components) {
        int subtype = mailTextType(v);
        ++j;
        if (subtype != CT_OTHER) best = j;
        if ((mailIsHtml && subtype == CT_HTML) ||
            (!mailIsHtml && subtype == CT_TEXT))
            break;
    }

    if (!best) best = 1;
    j = 0;
    foreach(v, w->components) {
        ++j;
        if (j != best) continue;
        formatMail(v, false);
        break;
    }
}

// Browse the email file.
char *emailParse(char *buf, bool plain)
{
	struct MHINFO *w;
	nattach = nimages = 0;
	preferPlain = plain;
	firstAttach = 0;
	mailIsHtml = mailShowsHtml = ignoreImages = false;
	fm = initString(&fm_l);
	w = headerGlean(buf, buf + strlen(buf), true);
	mailIsHtml = mailShowsHtml = (mailTextType(w) == CT_HTML);
// As an experiment, declare every email as html.
// That way we can always turn attachments into hyperlinks.
	mailShowsHtml = true;
	if(mailIsHtml & plain && !w->pretext)
		i_puts(MSG_NoPlain);
	if (mailShowsHtml)
		stringAndString(&fm, &fm_l, "<html>\n");
	formatMail(w, true);
// Remember, we always need a nonzero buffer
	if (!fm_l || fm[fm_l - 1] != '\n')
		stringAndChar(&fm, &fm_l, '\n');
	int n = 0;
	if(cw->imapMode3) n = cw->prev->imap_n;
// Setting the account doesn't always work in pop3, only imap.
// In pop3 I fetch from comcast, then gmail, so the current account is gmail, then I scan through all the emails and ask what you want to do with them.
// If you save them or such I store the account for all those emails as gmail, which is wrong.
// So screw it and only invoke this feature for imap.
	if(ismc && isimap && active_a) n = active_a - accounts + 1;
	createFormattedString(&cw->mailInfo, "%s>%s>%s>%s>%s>%d>", w->reply, w->tolist,
		w->cclist, w->ref, w->mid, n);
// We could also add in w->to but so far there isn't a need for it.

	if (!ismc && !mailShowsHtml)
		writeAttachments(w);
	debugPrint(5, "mailInfo: %s", cw->mailInfo);
	if (lastMailInfo) {
		freeMailInfo(lastMailInfo);
		lastMailInfo = 0;
		nzFree0(lastMailText);
	}
// it's clear, assign the new stuff
	lastMailInfo = w;
	lastMailWindowId = cw->f0.gsn;
	lastMailText = buf;
	return fm;
}

/*********************************************************************
Set up for a reply.
This looks at the first 5 lines, which could contain
subject
to
reply to
from
mail send
in no particular order.
Move replyt to the top and get rid of the others.
Then, if you have browsed a mail file,
grab the message id and reference it.
Also, if mailing to all, stick in the other recipients.
*********************************************************************/

bool setupReply(bool all, bool fwd)
{
	int subln, repln, major;
	char linetype[12];
	int j;
	char *out, *s, *t;
	bool rc;

// basic sanity
	if (cw->dirMode) {
		setError(fwd ? MSG_FwdDir : MSG_ReDir);
		return false;
	}
	if (cw->sqlMode) {
		setError(fwd ? MSG_FwdDB : MSG_ReDB);
		return false;
	}
	if (cw->irciMode | cw->ircoMode) {
		setError(fwd ? MSG_FwdIrc : MSG_ReIrc);
		return false;
	}
	if (cw->imapMode1 | cw->imapMode2) {
		setError(fwd ? MSG_FwdImap : MSG_ReImap);
		return false;
	}
	if (!cw->dol) {
		setError(fwd ? MSG_FwdEmpty : MSG_ReEmpty);
		return false;
	}
	if (cw->binMode) {
		setError(fwd ? MSG_FwdBinary : MSG_ReBinary);
		return false;
	}

	subln = repln = 0;
	strcpy(linetype, " xxxxxxxxxx");
	for (j = 1; j <= 10; ++j) {
		char *p;
		if (j > cw->dol)
			break;

		p = (char *)fetchLine(j, 1);

		if (memEqualCI(p, "subject:", 8) || memEqualCI(p, "sub:", 4)) {
			linetype[j] = 's';
			subln = j;
			goto nextline;
		}

		if (memEqualCI(p, "to ", 3)) {
			linetype[j] = 't';
			goto nextline;
		}

		if (memEqualCI(p, "from ", 5)) {
			linetype[j] = 'f';
			goto nextline;
		}

		if (memEqualCI(p, "mail sent ", 10)) {
			linetype[j] = 'w';
			goto nextline;
		}

		if (memEqualCI(p, "references:", 11)) {
			linetype[j] = 'v';
			goto nextline;
		}

		if (memEqualCI(p, "reply to ", 9)) {
			linetype[j] = 'r';
			repln = j;
			goto nextline;
		}

		s = p;
		while (isdigitByte(*s))
			++s;
		if (memEqualCI(s, " attachment", 11)
		    || memEqualCI(s, " image", 6)) {
			linetype[j] = 'a';
			goto nextline;
		}

// the missing subject at the end of the block
		if(*p == '\n' && repln && !subln) {
			static const char blank[] = "Subject:\n";
			nzFree(p);
			if(!addTextToBuffer((const uchar*)blank, strlen(blank), j - 1, false))
				return false;
			subln = j, linetype[j++] = 's';
			break;
		}

// line doesn't match anything we know
		nzFree(p);
		break;

nextline:
		nzFree(p);
	}

	if (!subln || !repln) {
		setError(MSG_ReSubjectReply);
		return false;
	}

	linetype[j] = 0;
// delete the lines we don't need
	for (--j; j >= 1; --j) {
		if (strchr("srv", linetype[j]))
			continue;
		delText(j, j);
		strmove(linetype + j, linetype + j + 1);
	}

// move reply to 1, if it isn't already there
	repln = strchr(linetype, 'r') - linetype;
	subln = strchr(linetype, 's') - linetype;
	if (repln != 1) {
		struct lineMap *map = cw->map;
		struct lineMap swap;
		struct lineMap *q1 = map + 1;
		struct lineMap *q2 = map + repln;
		swap = *q1;
		*q1 = *q2;
		*q2 = swap;
		if (subln == 1)
			subln = repln;
		repln = 1;
	}

// move subject to the end of the mail block, if it isn't already there
	j = strlen(linetype) - 1;
	if (j != subln) {
		struct lineMap *map = cw->map;
		struct lineMap swap;
		struct lineMap *q1 = map + j;
		struct lineMap *q2 = map + subln;
		swap = *q1;
		*q1 = *q2;
		*q2 = swap;
	}

	readReplyInfo(&major);

	out = initString(&j);
	if (!cw->mailInfo) {
		if (all) {
			setError(MSG_ReNoInfo);
			return false;
		}
	} else {

// Build the header lines and put them in the buffer
// to list, cc list, reference, account
		s = strchr(cw->mailInfo, '>') + 1;
		while (*s != '>') {
			t = strchr(s, ',');
			if (all) {
				stringAndString(&out, &j, "to:");
				stringAndBytes(&out, &j, s, t - s);
				stringAndChar(&out, &j, '\n');
			}
			s = t + 1;
		}
		++s;
		while (*s != '>') {
			t = strchr(s, ',');
			if (all) {
				stringAndString(&out, &j, "cc:");
				stringAndBytes(&out, &j, s, t - s);
				stringAndChar(&out, &j, '\n');
			}
			s = t + 1;
		}
		++s;
		t = strchr(s, '>');
		if (t[1] == '>') {
			i_puts(MSG_ReNoID);
			s = t + 2;
		} else {
			stringAndString(&out, &j, "References: <");
			if (*s != '>') {
				stringAndBytes(&out, &j, s, t - s);
				stringAndString(&out, &j, "> <");
			}
			s = t + 1;
			t = strchr(s, '>');
			if(t) { // should always happen
				stringAndBytes(&out, &j, s, ++t - s);
				s = t;
			} else s = s + strlen(s);
			stringAndChar(&out, &j, '\n');
		}
		int n = strtol(s, &s, 10);
		if(n > 0 && *s == '>' && !fwd) {
			stringAndString(&out, &j, "account:");
			stringAndNum(&out, &j, n);
			stringAndChar(&out, &j, '\n');
		}
	}

// forwarding, raw mail is attached, we don't need its text here.
// Just perhaps your comments on what you are forwarding.
	if(fwd) {
		int k;
		char *rmf;
		if(cw->dol > subln)
			delText(subln + 1, cw->dol);
// this is a crude overwrite, but we're never going to undo after this operation
		strcpy((char*)cw->map[1].text, "to:x\n");
		if(cw->browseMode) {
			int dest = sideBuffer(0, NULL, 0, NULL);
			if(dest) { // should always be nonzero
				Window *w = sessionList[dest].lw;
				w->map = cw->r_map;
				cw->r_map = 0;
				w->dol = w->dot = cw->r_dol;
				cw->r_dol = cw->r_dot = 0;
			}
			stringAndString(&out, &j, "fwd:");
			stringAndNum(&out, &j, dest);
			stringAndChar(&out, &j, '\n');
		} else {
			if(major < 0) {
				setError(MSG_NoUnformat);
				nzFree(out);
				return false;
			}
			if(!mailStash) {
				setError(MSG_NoRaw, major);
				nzFree(out);
				return false;
			}
			k = strlen(mailStash);
			rmf = allocMem(k + 12);
			sprintf(rmf, "%s/%05d", mailStash, major);
			if(access(rmf, 4)) {
				setError(MSG_NoRaw, major);
				nzFree(out);
				free(rmf);
				return false;
			}
// put the fwd directive into the file
			stringAndString(&out, &j, "fwd:");
			stringAndString(&out, &j, rmf);
			stringAndChar(&out, &j, '\n');
			free(rmf);
		}
	}

	rc = true;
	if (j)
		rc = addTextToBuffer((unsigned char *)out, j, 1, false);
	nzFree(out);
	cw->dot = fwd ? 1 : subln;
	return rc;
}

static void writeReplyInfo(const char *addstring)
{
	int rfh;		/* reply file handle */
	if(!mailReply) return;
	rfh = open(mailReply, O_WRONLY | O_APPEND | O_CREAT | O_CLOEXEC, MODE_private);
	if (rfh < 0)
		return;
	write(rfh, addstring, 12);
	write(rfh, cw->mailInfo, strlen(cw->mailInfo));
	write(rfh, "\n", 1);
	close(rfh);
}

static void readReplyInfo(int *r)
{
	int rfh;		/* reply file handle */
	const char *p;
	int ln, major, minor;
	char prestring[20];
	char *buf;
	int buflen;
	char *s, *t;

	*r = -1;
	if (cw->mailInfo) return;		// already there
// If brousing then it should already be there
	if(cw->browseMode) return;

// scan through the buffer looking for the Unformatted line,
// but stop if you hit an email divider.
	for (ln = 1; ln <= cw->dol; ++ln) {
		p = (char *)fetchLine(ln, -1);
		if (!memcmp
		    (p,
		     "======================================================================\n",
		     71))
			return;
		if (pstLength((pst) p) == 24
		    && sscanf(p, "Unformatted %d.%d", &major, &minor) == 2)
			goto found;
	}
	return;

found:
	*r = major;
// prestring is the search key
	sprintf(prestring, "%05d.%05d:", major, minor);
	rfh = open(mailReply, O_RDONLY | O_CLOEXEC);
	if (rfh < 0)
		return;
	if (!fdIntoMemory(rfh, &buf, &buflen, 0))
		return;
	close(rfh);

/* loop through lines looking for the key */
	for (s = buf; *s; s = t + 1) {
		t = strchr(s, '\n');
		if (!t)
			break;
		if (memcmp(s, prestring, 12))
			continue;
/* key match, put this string into mailInfo */
		s += 12;
		cw->mailInfo = pullString(s, t - s);
		break;
	}

	nzFree(buf);
}

/*********************************************************************
Functions beyond this point support integrated imap,
reading your email from within an edbrowse buffer.
*********************************************************************/

// bad utf8 disrupts searching through the buffer, but sometimes isoDecode()
// creates it. Here line could end in null or \n
#if 0
static void stripBadUtf8(uchar *line)
{
	uchar *s, *t, c, e;
	int j;
	for(s = t =  line; (c = *s) && c != '\n'; ++s) {
		if(!(c & 0x80)) goto copy; // ascii
		if(!(c & 0x40)) goto skip;
		e = ((c&0xfe)<<1), j = 0;
		while(e & 0x80) {
			if((s[++j]&0xc0) != 0x80) goto skip;
			e <<= 1;
		}
// this is valid utf8
		memmove(t, s, ++j);
		t += j, s += j, --s; continue;
copy: *t++ = c;
skip: ;
	}

	*t = c;
	if(c) t[1] = 0;
}
#endif

bool imapBufferPresent(void)
{
int i;
	for(i = 1; i <= maxSession; ++i) {
		struct ebSession *s = &sessionList[i];
		Window *w = s->lw;
	while (w) {
			if(w->imapMode1) return true;
			w = w->prev;
		}
		w = s->lw2;
	while (w) {
			if(w->imapMode1) return true;
			w = w->prev;
		}
	}
	return false;
}

bool imapBuffer(char *line)
{
	int act;

	line += 4;
	if(!*line) goto usage;
	spaceCrunch(line, true, false);
	if(!isdigitByte(*line)) goto usage;
	act = strtol(line, &line, 10);
	if(act < 0 || *line) goto usage;
	if(act == 0) { // special shutdown code
		if(!cw->imapMode1) {
			setError(MSG_ImapCompat0);
			return false;
		}
		freeWindows(context, false); // lop off stuff below
		if(cw->dol) delText(1, cw->dol);
		imapCleanupInBackground(cw->imap_h);
		cw->imap_h = 0;
		cw->imapMode1 = false;
		nzFree0(cf->firstURL);
		nzFree0(cf->fileName);
		return true;
	}
	if(!validAccount(act)) return false;
	if(!accounts[act - 1].imap) {
		setError(MSG_NotImap);
		return false;
}
	if(cw->sqlMode | cw->binMode | cw->dirMode | cw->browseMode | cw->irciMode | cw->ircoMode | cw->imapMode2) {
		setError(MSG_ImapCompat);
		return false;
	}

	freeWindows(context, false); // lop off stuff below

	if(cw->imapMode1) {
// changing from one server to another; tear the first one down
		imapCleanupInBackground(cw->imap_h);
		cw->imap_h = 0;
	}
	cw->imapMode1 = true; // temporary
// erase anything in the buffer.
		if(cw->dol) delText(1, cw->dol);
		nzFree0(cf->fileName);
		nzFree0(cf->firstURL);
	cw->imapMode1 = false;

// In case we haven't started curl yet.
	if (!curlActive) {
		eb_curl_global_init();
// we don't need cookies and cache for email, but http might follow.
		cookiesFromJar();
		setupEdbrowseCache();
	}

	CURL *h;
	struct MACCOUNT *a = accounts + act - 1;
	const char *login = a->login;
	const char *pass = a->password;
	CURLcode res = CURLE_OK;
// reload address book on each imap setup; you might have changed it.
// We do the same for each sendmail.
	loadAddressBook();
	active_a = a, isimap = true;
	get_mailbox_url(a);
	h = newFetchmailHandle(login, pass);
	res = setCurlURL(h, mailbox_url);
	if (res != CURLE_OK) goto login_error;
	res = getMailData(h);
	if (res != CURLE_OK) goto login_error;

	setFolders(h);
// setFolders() prints out the stats in mail client mode.
// Here in the buffer, it builds strings, which we add to the current buffer.
// Clean up the structures that we don't use here.
	nzFree0(topfolders);
	nzFree0(tf_cbase);
	if(!n_folders) {
		setError(MSG_NoFolders);
		imapCleanupInBackground(h);
		return false;
	}
	cw->imap_h = h;
	cw->imap_n = act;
// There's stuff to push into the buffer, but first set the mode,
// so it doesn't think we can undo things later.
	cw->imapMode1 = true;
	cf->firstURL = cloneString(mailbox_url);
	createFormattedString(&cf->fileName, "imap %d", act);
	strcpy(cw->imap_env, envelopeFormat);
	cw->imap_l = fetchLimit;
	addTextToBuffer((uchar *)imapLines, iml_l, 0, false);
	addTextToBackend(imapPaths);
	nzFree(imapLines), nzFree(imapPaths);
	if(!mailReply) debugPrint(1, "maildir is missing, some information may not be stored for future replies.");
// a byte count, as though you had read a file.
	debugPrint(1, "%d", iml_l);
	return true;

usage:
	setError(MSG_ImapUsage);
	return false;

login_error:
	ebcurl_setError(res, mailbox_url, 0, cerror);
	imapCleanupInBackground(h);
	return false;
}

bool imap1rf(void)
{
	CURLcode res;
	CURL *h = cw->imap_h;
	int act = cw->imap_n;
	struct MACCOUNT *a = accounts + act - 1;
	bool retry = false;
	active_a = a, isimap = true;
	freeWindows(context, false);
	if(cw->dol) delText(1, cw->dol);
// in case you changed debug levels
	curl_easy_setopt(h, CURLOPT_VERBOSE, (long) (debugLevel >= 4));
again:
	curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, NULL);
	res = getMailData(h);
	if (res != CURLE_OK) {
		nzFree0(mailstring);
		if(!retry) { retry = true; goto again; }
// error getting the folders, revert back to an empty buffer
		ebcurl_setError(res, cf->firstURL, 0, cerror);
teardown:
		imapCleanupInBackground(h);
		cw->imap_h = 0;
		cw->imapMode1 = false;
		nzFree0(cf->firstURL);
		nzFree0(cf->fileName);
		return false;
	}
	setFolders(cw->imap_h);
	nzFree0(topfolders);
	nzFree0(tf_cbase);
	if(!n_folders) {
// there were folders before but none now? Should never happen!
		setError(MSG_NoFolders);
		goto teardown;
	}
	addTextToBuffer((uchar *)imapLines, iml_l, 0, false);
	addTextToBackend(imapPaths);
	nzFree(imapLines), nzFree(imapPaths);
// a byte count, as though you had read a file.
	debugPrint(1, "%d", iml_l);
	return true;
}

static void makeLinesAndUids(const struct FOLDER *f)
{
	int j;
	const struct MIF *mif;
	char *p;
	mif = f->mlist;
	imapLines = initString(&iml_l);
	imapPaths = initString(&imp_l);
	for (j = 0; j < f->nfetch; ++j, ++mif) {
		char uidbuf[12];
		printEnvelope(mif, &p);
		stringAndString(&imapLines, &iml_l, p);
		stringAndChar(&imapLines, &iml_l, '\n');
		nzFree(p);

		sprintf(uidbuf, "%d%c", mif->uid, EFS_I);
		stringAndString(&imapPaths, &imp_l, uidbuf);
		p = mif->subject;
		if(!p[0]) p = "?";
		stringAndString(&imapPaths, &imp_l, p);
		stringAndChar(&imapPaths, &imp_l, EFS_I);
		p = mif->from;
		if(p[0]) {
			stringAndString(&imapPaths, &imp_l, p);
			stringAndChar(&imapPaths, &imp_l, ' ');
		}
		p = mif->reply;
		if(!p[0]) p = "?";
		stringAndString(&imapPaths, &imp_l, p);
		stringAndChar(&imapPaths, &imp_l, EFS_I);
		stringAndChar(&imapPaths, &imp_l, EFS_I);
		p = mif->to;
		if(p[0]) {
			stringAndString(&imapPaths, &imp_l, p);
			stringAndChar(&imapPaths, &imp_l, ' ');
		}
		p = mif->prec;
		if(!p[0]) p = "?";
		stringAndString(&imapPaths, &imp_l, p);
		stringAndChar(&imapPaths, &imp_l, EFS_I);
		p = mif->sent ? conciseTime(mif->sent) : "?";
		stringAndString(&imapPaths, &imp_l, p);
		stringAndChar(&imapPaths, &imp_l, EFS_I);
		stringAndNum(&imapPaths, &imp_l, mif->size);
		stringAndChar(&imapPaths, &imp_l, EFS_I);
		stringAndString(&imapPaths, &imp_l, conciseSize(mif->size));
		stringAndChar(&imapPaths, &imp_l, EFS_I);
// The unstar() and restar() functions have to fiddle with this field.
// This read/unread field has to be the last one in the sequence.
		stringAndString(&imapPaths, &imp_l, mif->seen ? "read" : "unread");
		stringAndChar(&imapPaths, &imp_l, EFS_I);
		stringAndChar(&imapPaths, &imp_l, '\n');
	}
}

// the ls... commands in imap mode
void lsEnvelope(const char *lsmode)
{
	int i, j, l;
	static const char order[] = "uyfxtdlzr";
	char *p, *q;
const char *mark[10];
	const Window *pw = cw->prev; // previous window
	const char *title = (const char *)(cw->imapMode2 ? cw->r_map[cw->dot].text :
	pw->r_map[pw->dot].text);
	mark[0] = title;
	for(i = 1; i < 10; ++i)
		mark[i] = strchr(mark[i-1], EFS_I) + 1;

	p = initString(&l);
	while(*lsmode) {
		j = strchr(order, *lsmode) - order;
		if(l) stringAndChar(&p, &l, ' ');
		stringAndBytes(&p, &l, mark[j], mark[j+1] - mark[j] - 1);
		++lsmode;
	}

	q = p + l;
	isoDecode(p, &q);
	*q = 0;
	eb_puts(p);
	nzFree(p);
}

// rf parameter means this is a refresh of envelopes
bool folderDescend(const char *path, bool rf)
{
	CURL *h = cw->imap_h;
	int act = cw->imap_n;
	struct MACCOUNT *a = accounts + act - 1;
	Window *w;

	active_a = a, isimap = true;
	struct FOLDER f0;
	memset(&f0, 0, sizeof(f0));
	f0.path = rf ? cw->baseDirName : path;
	curl_easy_setopt(h, CURLOPT_VERBOSE, (long) (debugLevel >= 4));
	if(!examineFolder(h, &f0, false)) {
//Oops, problem.
		if(rf && cw->dol) delText(1, cw->dol);
		cleanFolder(&f0);
		return false;
	}
	makeLinesAndUids(&f0);
	if(!rf) {
		freeWindows(context, false); // lop off stuff below
// make new window
		w = createWindow();
		w->imap_h = h;
		w->imap_n = act;
		w->imap_l = cw->imap_l;
		strcpy(w->imap_env, cw->imap_env);
		w->baseDirName = cloneString(path);
		w->r_dot = cw->dot;
		w->prev = cw, cw = w, sessionList[context].lw = cw, cf = &cw->f0;
		cw->imapMode2 = true;
		createFormattedString(&cf->fileName, "envelopes %s", path);
	} else {
		if(cw->dol) delText(1, cw->dol);
	}
// if the folder is empty you get an empty buffer.
	if(f0.nfetch) {
		addTextToBuffer((uchar *)imapLines, iml_l, 0, false);
		addTextToBackend(imapPaths);
		nzFree0(imapLines);
		nzFree0(imapPaths);
	}
// a byte count, as though you had read a file.
	debugPrint(1, "%d", iml_l);
	cleanFolder(&f0);
	return true;
}

// rf parameter means refresh
bool folderSearch(const char *path, char *search, bool rf)
{
	CURLcode res = CURLE_OK;
	CURL *h = cw->imap_h;
	int act = cw->imap_n;
	struct MACCOUNT *a = accounts + act - 1;
	Window *w;
	const char *t = search;
	char *u;
	bool unseen = false, retry = false;

	if(*t == 'u') ++t, unseen = true;
	if(*t) ++t;
	skipWhite2(&t);
	if(!*t && (!unseen || (search[1] && !isspace(search[1])))) {
		setError(MSG_Empty);
		return false;
	}
	if (strchr(t, '"')) {
		setError(MSG_SearchQuote);
		return false;
	}
	if(strlen(t) > 160) {
		setError(MSG_RexpLong);
		return false;
	}

	if(rf && cw->dol)
		delText(1, cw->dol);

	active_a = a, isimap = true;
	curl_easy_setopt(h, CURLOPT_VERBOSE, (long) (debugLevel >= 4));
// We have to select the folder first, then search
// Technically we don't have to on refresh, but I will anyways,
// in case it's been a long time and we logged out and need to reselect.
	if(rf) path = cw->baseDirName;
again:
	createFormattedString(&u, "SELECT \"%s\"", path);
	curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, u);
	free(u);
	res = getMailData(h);
	nzFree0(mailstring);
	if(res != CURLE_OK) {
		if(!retry) { retry = true; goto again; }
		ebcurl_setError(res, cf->firstURL, 0, cerror);
		return false;
	}

	struct FOLDER f0;
	memset(&f0, 0, sizeof(f0));
	f0.path = path;
	if(imapSearch(h, &f0, search + unseen, unseen, &res) <= 0) {
		cleanFolder(&f0);
		if(res != CURLE_OK)
			ebcurl_setError(res, cf->firstURL, 0, cerror);
		return false;
	}

	if(!rf) {
		freeWindows(context, false); // lop off stuff below
// make new window
		w = createWindow();
		w->imap_h = h;
		w->imap_n = act;
		w->imap_l = cw->imap_l;
		strcpy(w->imap_env, cw->imap_env);
		w->baseDirName = cloneString(path);
		w->r_dot = cw->dot;
// I'm overloading this field abit, it's obviously not an email
		w->mail_raw = cloneString(search);
		w->prev = cw, cw = w, sessionList[context].lw = cw, cf = &cw->f0;
		cw->imapMode2 = true;
		createFormattedString(&cf->fileName, "envelopes %s /%s", path, search);
	}
	makeLinesAndUids(&f0);
	addTextToBuffer((uchar *)imapLines, iml_l, 0, false);
	addTextToBackend(imapPaths);
	nzFree0(imapLines);
	nzFree0(imapPaths);

// a byte count, as though you had read a file.
	debugPrint(1, "%d", iml_l);
	cleanFolder(&f0);
	return true;
}

// Remove the "unseen" * from a line.
// This will, sadly, remove the leading * from a subject field.
// So we need to improve this some day.
// n is the line number.
static void unstar(int n)
{
	char *s;
	int i, l;

	s = (char*)cw->r_map[n].text;
	l = strlen(s);
// should end in unread mark, might end in read mark if something is wrong
	if(s[l - 6] == 'n') {
		strcpy(s + l - 7, "read");
		s[l - 3] = EFS_I;
		s[l - 2] = 0;
	}

	s = (char*)cw->map[n].text;
	l = pstLength((uchar*)s);
	if(*s == '*') {
		memmove(s, s+1, l-1);
	} else {
		for(i = 0; i < l - 3; ++i, ++s) {
			if(s[0] != '|' || s[1] != ' ' || s[2] != '*') continue;
			i += 2, s += 2;
			memmove(s, s + 1, l - i - 1);
			break;
		}
	}
}

// Put stars back after messages are marked unread.
// Unlike the above, this assumes the envelope has not changed since you
// loaded the lines in the buffer. (Otherwise it's not practical.)
// Thus we know where the * should be.
// Remember that the * might already be there.
static void restar(int n)
{
	char *s, *t, *newline;
	int i, j, l;
	const char *fs = cw->imap_env;

	s = (char*)cw->r_map[n].text;
	l = strlen(s);
// should end in read mark, might end in unread mark if something is wrong
	if(s[l - 6] == EFS_I) {
		s = realloc(s, l + 3);
		cw->r_map[n].text = (uchar*)s;
		strcpy(s + l - 5, "unread");
		s[l + 1] = EFS_I;
		s[l + 2] = 0;
	}

	for(i = j = 0; fs[i]; ++i) {
		if(fs[i] == 'r') break;
		if(fs[i] != 'n') ++j;
	}
if(!fs[i]) return; // no read indicator
// j is the number of delimiters before the *

	s = t = (char*)cw->map[n].text;
	l = pstLength((uchar*)s);
	while(j) {
// step ahead to next delimiter
		while(*t != '\n') {
			if(*t == '|' && t > s && t[-1] == ' ' && t[1] == ' ') {
				--j, t += 2;
				break;
			}
			++t;
		}
		if(*t == '\n') return; // not enough delimiters
	}

	if(*t == '*') return; // * already there

	newline = allocMem(l + 2);
	j = t - s;
	memcpy(newline, s, j);
	newline[j] = '*';
	memcpy(newline + j + 1, t, l - j);
	newline[l + 1] = 0;
	cnzFree(s);
	cw->map[n].text = (uchar*)newline;
}

bool mailDescend(const char *title, char cmd)
{
	CURLcode res;
	CURL *h = cw->imap_h;
	int act = cw->imap_n;
	int uid = atoi(title);
	const char *subj = strchr(title, EFS_I) + 1;
	char *s2 = (char*)strchr(subj, EFS_I);
	const char *path;
	char *vr;
	struct MACCOUNT *a = accounts + act - 1;
	Window *w;
	bool emode = (cmd == 'u'); // just edit don't browse
	if(emode) cmd = 'g';
	bool showcount = (cmd == 'g' || cmd == 't');
	struct FOLDER f0;

	active_a = a, isimap = true;
	curl_easy_setopt(h, CURLOPT_VERBOSE, (long) (debugLevel >= 4));
	path = cw->baseDirName;
	f0.path = path; // that's all we need in f0

	res = downloadBody(h, &f0, uid);
	if(res != CURLE_OK) {
// A partial read of a big email doesn't return the error, though it does print an error.
// In other words, we march along.
		ebcurl_setError(res, cf->firstURL, 0, cerror);
		imapCleanupInBackground(h);
		cw->imap_h = 0;
		cw->imapMode2 = false;
		cw->prev->imap_h = 0;
		cw->prev->imapMode1 = false;
		return false;
	}

	if(showcount) debugPrint(1, "%d", mailstring_l);
	unstar(cw->dot);
	freeWindows(context, false); // lop off stuff below
// make new window
	w = createWindow();
	w->imap_n = uid;
	w->prev = cw, cw = w, sessionList[context].lw = cw, cf = &cw->f0;
	cw->imapMode3 = true;
	*s2 = 0; // I'll put it back
	createFormattedString(&cf->fileName, "mail %s", subj);
	*s2 = EFS_I;
	vr = cf->fileName + strlen(cf->fileName);
	isoDecode(cf->fileName, &vr);
	*vr = 0;
	iuReformat(mailstring, mailstring_l, &mailu8, &mailu8_l);
	if(mailu8) {
		addTextToBuffer((pst) mailu8, mailu8_l, 0, false);
		cw->mail_raw = mailu8, cw->imap_l = mailu8_l, nzFree(mailstring);
	} else {
		addTextToBuffer((pst) mailstring, mailstring_l, 0, false);
		cw->mail_raw = mailstring, cw->imap_l = mailstring_l;
	}
	mailstring = 0;
	cw->changeMode = false;

	if(!emode) {
		browseCurrentBuffer(NULL, (cmd == 't'));
	} else
		cw->imapMode3 = false;
	if(!showcount) fileSize = -1; // don't print byte count
	return true;
}

bool imapMovecopy(int l1, int l2, char cmd, char *dest)
{
	CURLcode res;
	CURL *h = cw->imap_h;
	int act = cw->imap_n;
	const char *path;
	const Window *pw = cw->prev; // previous window
	struct MACCOUNT *a = accounts + act - 1;
	int l0;
	char cust_cmd[80];
	bool rc;

	if(!l1) {
		setError(MSG_AtLine0);
		return false;
	}

	skipWhite2(&dest);
	if(!*dest) { // nothing there
baddest:
		setError(MSG_BadDest);
		return false;
	}
	path = folderByNameW(pw, dest);
	if(!path) // already printed some helpful messages
		goto baddest;
	if(stringEqual(path, cw->baseDirName)) {
		i_puts(MSG_SameFolder);
		goto baddest;
	}

	imapLines = initString(&iml_l);
	sprintf(cust_cmd, "UID %s ",
	     ((a->move_capable && cmd == 'm') ? "MOVE" : "COPY"));
	stringAndString(&imapLines, &iml_l, cust_cmd);
// loop over lines in range, is there a limit to the length of the resulting
// imap line, with its comma separated list of uids?
	for(l0 = l1; l1 <= l2; ++l1) {
		const char *title = (char*)cw->r_map[l1].text;
		int uid = atoi(title);
		stringAndNum(&imapLines, &iml_l, uid);
		stringAndChar(&imapLines, &iml_l, (l1 < l2 ? ',' : ' '));
	}
	stringAndChar(&imapLines, &iml_l, '"');
	stringAndString(&imapLines, &iml_l, path);
	stringAndChar(&imapLines, &iml_l, '"');

	rc = tryTwice(h, cw->baseDirName, imapLines);
	nzFree0(imapLines);
	if(!rc) return false;

	if(cmd == 'm' && !a->move_capable) {
// move is copy + delete, this is the delete part.
// You'll see it again in the next function.
		imapLines = initString(&iml_l);
		stringAndString(&imapLines, &iml_l, "uid STORE ");
		for(l1 = l0; l1 <= l2; ++l1) {
			const char *title = (char*)cw->r_map[l1].text;
			int uid = atoi(title);
			stringAndNum(&imapLines, &iml_l, uid);
			stringAndChar(&imapLines, &iml_l, (l1 < l2 ? ',' : ' '));
		}
		stringAndString(&imapLines, &iml_l, "+FLAGS (\\DELETED)");
// I don't do the retry here; we just succeeded above so we should be ok.
		curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, imapLines);
		nzFree0(imapLines);
		res = getMailData(h);
		nzFree0(mailstring);
		if (res != CURLE_OK) {
			ebcurl_setError(res, cf->firstURL, 0, cerror);
			return false;
		}
	expunge(h);
	}

	if(cmd == 'm')
		delText(l0, l2);
	return true;
}

bool imapDelete(int l1, int l2, char cmd)
{
	CURL *h = cw->imap_h;
	int act = cw->imap_n;
	struct MACCOUNT *a = accounts + act - 1;
	int l0;
	bool rc;

	if(!l1) {
		setError(MSG_AtLine0);
		return false;
	}

// does delete really mean move?
	if(a->dxtrash && !a->dxfolder[cw->r_dot]) {
		char destn[8];
		if(!a->move_capable) {
			setError(MSG_NMC);
			return false;
		}
		sprintf(destn, "%d", a->dxtrash);
		if(!imapMovecopy(l1, l2, 'm', destn)) return false;
		goto D_check;
	}

	imapLines = initString(&iml_l);
	stringAndString(&imapLines, &iml_l, "UID STORE ");
// loop over lines in range, is there a limit to the length of the resulting
// imap line, with its comma separated list of uids?
	for(l0 = l1; l1 <= l2; ++l1) {
		const char *title = (char*)cw->r_map[l1].text;
		int uid = atoi(title);
		stringAndNum(&imapLines, &iml_l, uid);
		stringAndChar(&imapLines, &iml_l, (l1 < l2 ? ',' : ' '));
	}
	stringAndString(&imapLines, &iml_l, "+FLAGS (\\DELETED)");

	rc = tryTwice(h, cw->baseDirName, imapLines);
	nzFree0(imapLines);
	if(!rc) return false;
	expunge(h);
	delText(l0, l2);

D_check:
	if(cmd == 'D') printDot();
	return true;
}

// Function optimized for g/re/m or g/re/t
bool imapMovecopyG(char cmd, const char *uids, char *dest)
{
	CURLcode res;
	CURL *h = cw->imap_h;
	int act = cw->imap_n;
	const char *path;
	const Window *pw = cw->prev; // previous window
	struct MACCOUNT *a = accounts + act - 1;
	char *custom;
	bool rc;

	skipWhite2(&dest);
	if(!*dest) { // nothing there
baddest:
		setError(MSG_BadDest);
		return false;
	}
	path = folderByNameW(pw, dest);
	if(!path) // already printed some helpful messages
		goto baddest;
	if(stringEqual(path, cw->baseDirName)) {
		i_puts(MSG_SameFolder);
		goto baddest;
	}

	createFormattedString(&custom, "UID %s %s \"%s\"",
	     ((a->move_capable && cmd == 'm') ? "MOVE" : "COPY"),
	uids, path);
	rc = tryTwice(h, cw->baseDirName, custom);
	nzFree(custom);
	if(!rc) return false;

	if(cmd != 'm' || a->move_capable) return true;
// move is copy + delete, this is the delete part.
// You'll see it again in the next function.
	createFormattedString(&custom, "UID STORE %s +FLAGS (\\DELETED)", uids);
// I don't do the retry here; we just succeeded above so we should be ok.
	curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, custom);
	nzFree(custom);
	res = getMailData(h);
	nzFree0(mailstring);
	if (res != CURLE_OK) {
		ebcurl_setError(res, cf->firstURL, 0, cerror);
		return false;
	}
	expunge(h);
	return true;
}

// Function optimized for g/re/d
bool imapDeleteG(const char *uids)
{
	CURL *h = cw->imap_h;
	int act = cw->imap_n;
	struct MACCOUNT *a = accounts + act - 1;
	char *custom;
	bool rc;

// does delete really mean move?
	if(a->dxtrash && !a->dxfolder[cw->r_dot]) {
		char destn[8];
		if(!a->move_capable) {
			setError(MSG_NMC);
			return false;
		}
		sprintf(destn, "%d", a->dxtrash);
		return imapMovecopyG('m', uids, destn);
	}

	createFormattedString(&custom, "UID STORE %s +FLAGS (\\DELETED)", uids);
	rc = tryTwice(h, cw->baseDirName, custom);
	nzFree(custom);
	if(!rc) return false;
	expunge(h);
	return true;
}

bool imapMarkRead(int l1, int l2, char sign)
{
	CURL *h = cw->imap_h;
	int l0;
	bool rc;

	if(!l1) {
		setError(MSG_AtLine0);
		return false;
	}

	if(sign == 0) sign = '+';
	imapLines = initString(&iml_l);
	stringAndString(&imapLines, &iml_l, "UID STORE ");
// loop over lines in range, is there a limit to the length of the resulting
// imap line, with its comma separated list of uids?
	for(l0 = l1; l1 <= l2; ++l1) {
		const char *title = (char*)cw->r_map[l1].text;
		int uid = atoi(title);
		stringAndNum(&imapLines, &iml_l, uid);
		stringAndChar(&imapLines, &iml_l, (l1 < l2 ? ',' : ' '));
	}
	stringAndChar(&imapLines, &iml_l, sign);
	stringAndString(&imapLines, &iml_l, "FLAGS (\\SEEN)");

	rc = tryTwice(h, cw->baseDirName, imapLines);
	nzFree0(imapLines);
	if(!rc) return false;

	for(l1 = l0; l1 <= l2; ++l1)
		if(sign == '+') unstar(l1); else restar(l1);
	return true;
}

bool imapMovecopyWhileReading(char cmd, char *dest)
{
	CURLcode res;
	const Window *pw = cw->prev;
	const Window *pw2 = pw->prev;
	int uid = cw->imap_n;
	CURL *h = pw->imap_h;
	int act = pw->imap_n;
	struct MACCOUNT *a = accounts + act - 1;
	const char *path;
	char *t;
	bool rc;
	char cust_cmd[80];

	skipWhite2(&dest);
	if(!*dest) { // nothing there
baddest:
		setError(MSG_BadDest);
		return false;
	}
	path = folderByNameW(pw2, dest);
	if(!path) // already printed some helpful messages
		goto baddest;
	if(stringEqual(path, pw->baseDirName)) {
		i_puts(MSG_SameFolder);
		goto baddest;
	}

	createFormattedString(&t, "UID %s %d \"%s\"", 	     ((a->move_capable && cmd == 'm') ? "MOVE" : "COPY"), uid, path);
	rc = tryTwice(h, pw->baseDirName, t);
	nzFree0(t);
	if(!rc) return false;

	if(cmd == 'm' && !a->move_capable) {
		sprintf(cust_cmd, "UID STORE %d +FLAGS (\\DELETED)", uid);
		curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, cust_cmd);
		res = getMailData(h);
		nzFree0(mailstring);
		if (res != CURLE_OK) {
			ebcurl_setError(res, cf->firstURL, 0, cerror);
			return false;
		}
		expunge(h);
	}

	if(cmd == 't') return true; // copy, nothing else to do

	undoSpecialClear();
	saveSubstitutionStrings();
	if (!cxQuit(context, 1)) return false;
	sessionList[context].lw = cw = (Window*)pw;
	restoreSubstitutionStrings(cw);
// don't delete anything if dot has moved
	if(uid == atoi((char*)cw->r_map[cw->dot].text)) {
		delText(cw->dot, cw->dot);
		if(debugLevel >= 1)
			printDot();
	} else {
		if(debugLevel >= 1)
			i_puts(MSG_DotMoved);
	}
	return true;
}

bool imapDeleteWhileReading(void)
{
	const Window *pw = cw->prev;
	int uid = cw->imap_n;
	CURL *h = pw->imap_h;
	int act = pw->imap_n;
	struct MACCOUNT *a = accounts + act - 1;
	bool rc;
	char cust_cmd[80];

// does delete really mean move?
	if(a->dxtrash && !a->dxfolder[pw->r_dot]) {
		char destn[8];
		if(!a->move_capable) {
			setError(MSG_NMC);
			return false;
		}
		sprintf(destn, "%d", a->dxtrash);
		return imapMovecopyWhileReading('m', destn);
	}

	sprintf(cust_cmd, "UID STORE %d +FLAGS (\\DELETED)", uid);
	rc = tryTwice(h, pw->baseDirName, cust_cmd);
	if(!rc) return false;
	 expunge(h);

	undoSpecialClear();
	saveSubstitutionStrings();
	if (!cxQuit(context, 1))
		return false;
	sessionList[context].lw = cw = (Window*)pw;
	restoreSubstitutionStrings(cw);
// don't delete anything if dot has moved
	if(uid == atoi((char*)cw->r_map[cw->dot].text)) {
		delText(cw->dot, cw->dot);
		if(debugLevel >= 1)
			printDot();
	} else {
		if(debugLevel >= 1)
			i_puts(MSG_DotMoved);
	}
	return true;
}

bool saveEmailWhileReading(char key, const char *name)
{
	const char *redirect = 0;
	int fh, fsize;
	bool exists, delflag = false;
	if(isupper(key)) key = tolower(key), delflag = true;
	if(!name[0]) {
		name = 0;
// get a default name if we have the information
		if(lastMailInfo && lastMailWindowId == cw->f0.gsn)
			redirect = defaultSaveFilename(0, 0);
	}

saveMail:
	if (!name)
		name = getFileName(MSG_FileName, redirect, false, false, 0);
	if (stringEqual(name, "x"))
		return true;
	exists = fileTypeByName(name, 0);
	fh = open(name, O_WRONLY | O_TEXT | O_CREAT | O_APPEND | O_CLOEXEC, MODE_rw);
	if (fh < 0) {
		i_printf(MSG_NoCreate, name);
		name = 0;
		goto saveMail;
	}
	if (exists)
		write(fh, "======================================================================\n", 71);
	if (key == 'u') {
		if (write(fh, cw->mail_raw, cw->imap_l) < cw->imap_l) {
badsave:
			i_printf(MSG_NoWrite, name);
			close(fh);
			name = 0;
			goto saveMail;
		}
		fsize = cw->imap_l;
	} else {
// key = w, write the file and save the original unformatted
		saveRawMail(cw->mail_raw, cw->imap_l);
		if((fsize = saveFormattedMail(fh)) < 0) goto badsave;
	}
	close(fh);
	debugPrint(1, "%ld", fsize);

	if(key == 'w') {
		ignoreImages = false;
		if(lastMailInfo && lastMailWindowId == cw->f0.gsn && !mailShowsHtml)
			writeAttachments(lastMailInfo);
	}

	if(delflag) return imapDeleteWhileReading();
	return true;
}

bool saveEmailWhileEnvelopes(char key, const char *name)
{
	const char *title = (char*)cw->r_map[cw->dot].text;
	if(!mailDescend(title, tolower(key))) return false;
	if(!saveEmailWhileReading(key, name)) return false;
// if lower case, we didn't delete the email, and didn't pop,
// but we should still be on the envelope page so pop back up now.
	if(islower(key)) {
		Window *pw = cw->prev;
		cxQuit(context, 1);
		sessionList[context].lw = cw = pw;
		printDot();
	}
	return true;
}

bool rfWhileReading(void)
{
	Window *pw = cw->prev;
// pop and go
		cxQuit(context, 1);
		sessionList[context].lw = cw = pw;
// if you went up and moved dot, you will be refreshing into a new email.
	return mailDescend((char*)cw->r_map[cw->dot].text, 'g');
}

bool addFolders(void)
{
	CURLcode res;
	CURL *h = cw->imap_h;
	int l, nlines = 0;
	uchar *line1, *t;
	char *line2, *v;

	curl_easy_setopt(h, CURLOPT_VERBOSE, (long) (debugLevel >= 4));
	if (a_plus) line1 = a_plus;
	else line1 = inputLine(true);

	while (line1[0] != '.' || line1[1] != '\n') {
// clean up any bad characters
		for(l = 0, t = line1; *t != '\n'; ++t, ++l) {
			if(*t == '"') *t = '\'';
			if(*t < ' ') *t = ' ';
		}
		line2 = allocMem(++l);
		memcpy(line2, line1, l);
		line2[l - 1] = 0;
		createFormattedString(&v, "CREATE \"%s\"", line2);
		curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, v);
		free(v);
		res = getMailData(h);
		nzFree0(mailstring);
		if (res != CURLE_OK) {
			i_printf(MSG_NoCreate3, line2);
			ebcurl_setError(res, cf->firstURL, 0, cerror);
			nzFree(line2);
			goto done;
		}
		++nlines;
		nzFree(line2);
		if(a_end) break;
		line1 = inputLine(true);
	}

done:
	nzFree0(a_plus), a_end = false;
/*********************************************************************
Why do we need to refresh?
If you create snork under gmail, does it become [Gmail]/snork?
I don't know, and even if I did, that doesn't speak to other imap servers.
You might create snork and be unable to access it because the path is wrong.
Furthermore, if we simply add snork to the buffer, the positions of the folders shift.
trash may be in position 9 instead of 8.
imask and dx have been compiled to be bits in an array, corresponding to the folders.
This has to be recompiled based on the folders in their new positions.
The easiest way to do that is to refresh - so here we go.
*********************************************************************/
	if(nlines) return imap1rf();
	return true;
}

bool deleteFolder(int ln)
{
	CURLcode res;
	CURL *h = cw->imap_h;
	int l;
	char *v, *p;
	char inbuf[80];

	curl_easy_setopt(h, CURLOPT_VERBOSE, (long) (debugLevel >= 4));
	p = (char*)fetchLine(ln, -1);
	l = strchr(p, ':') - p; // this should always work
	p[l] = 0; // I'll put it back
// This is too consequential to just do it.
	printf("Are you sure you want to delete the folder %s, and all emails therein? ", p);
	fflush(stdout);
	if (!fgets(inbuf, sizeof(inbuf), stdin))
		exit(1);
	if(!stringEqual(inbuf, "y\n") && !stringEqual(inbuf, "yes\n")) {
		p[l] = ':';
		i_puts(MSG_Abort);
		return true;
	}
	createFormattedString(&v, "DELETE \"%s\"", p);
	curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, v);
	free(v);
	res = getMailData(h);
	nzFree0(mailstring);
	if (res != CURLE_OK) {
		i_printf(MSG_NoDelete3, p);
		p[l] = ':';
		ebcurl_setError(res, cf->firstURL, 0, cerror);
		return false;
	}
	p[l] = ':';
	return imap1rf();
}

bool renameFolder(const char *src, const char *dest)
{
	CURLcode res;
	CURL *h = cw->imap_h;
	char *v;

	curl_easy_setopt(h, CURLOPT_VERBOSE, (long) (debugLevel >= 4));
	createFormattedString(&v, "RENAME \"%s\" \"%s\"", src, dest);
	curl_easy_setopt(h, CURLOPT_CUSTOMREQUEST, v);
	free(v);
	res = getMailData(h);
	nzFree0(mailstring);
	if (res != CURLE_OK) {
		i_printf(MSG_NoRename3, src);
		ebcurl_setError(res, cf->firstURL, 0, cerror);
		return false;
	}
	return true;
}

// cleanup of an imap session can take over a minute, in some cases, we don't know why.
// The client just exits, but we can't, so we push the cleanup into another thread.
static void *imapCleanupThread(void *ptr)
{
	CURL **box = ptr;
	CURL *h = *box;
	curl_easy_cleanup(h);
	debugPrint(3, "imap close");
	free(box);
	return NULL;
}

void imapCleanupInBackground(CURL *h)
{
// If this causes any trouble than just easy_cleanup and return
	pthread_t tid;
	CURL **box = allocMem(sizeof(CURL*));
	*box = h;
	pthread_create(&tid, NULL, imapCleanupThread, (void *)box);
}
