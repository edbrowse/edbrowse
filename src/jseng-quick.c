/*********************************************************************
This is the back-end process for javascript.
We receive calls from edbrowse,
getting and setting properties for various DOM objects.
This is the quickjs-ng version.
*********************************************************************/

#include "eb.h"

#if defined(__APPLE__)
#include <malloc/malloc.h>
#else
#include <malloc.h>
#endif
#include <stddef.h>
#include <sys/utsname.h>

#include "quickjs.h"
#include <openssl/rand.h>
#include <zlib.h>

static JSRuntime *jsrt;

/*********************************************************************
JS_FreeValue takes context as an argument,
but only uses it to find the runtime that owns it.
The heap lives in the runtime, not in each context.

void JS_FreeValue(JSContext *ctx, JSValue v)
{
    JS_FreeValueRT(ctx->rt, v);
}

Edbrowse has only one quickjs runtime.
Every context is owned by jsrt, points to jsrt, and we can skip that step.
Also, a bug crept in where the context pointer was null.
reexpandFrame() in http.c tried to replace a frame
and the new web page didn't come in.
The old context was freed and a new one was not created, leaving cx = null.
The next JS_FreeValue call bounced off a null pointer and blew up.
Such bugs can be avoided by simply using jsrt all the time.
In the same way, JS_FreeCString only depends on the runtime, and can be
macro-ized. But js_free_cstring is not exported,
so we have to bounce through the master window context.
*********************************************************************/

#define JS_Release(v) JS_FreeValueRT(jsrt, v)
#define JS_ReleaseString(s) JS_FreeCString(mwc, s)

const char *jsSourceFile; // sourcefile providing the javascript
int jsLineno; // line number
static int js_eval_flag = JS_EVAL_TYPE_GLOBAL; // global, module etc
static bool js_running;
static JSContext *mwc; // master window context
static JSContext *freeing_context = NULL;

// Find window and frame based on the js context. Set cw and cf accordingly.
// This is inefficient, but is not called very often.
static bool frameFromContext(jsobjtype cx)
{
    int i;
    Window *w;
    Frame *f;
    if(cx == mwc) return false; // should never happen
    for (i = 1; i <= maxSession; ++i) {
        for (w = sessionList[i].lw; w; w = w->prev) {
            for (f = &(w->f0); f; f = f->next) {
                if(f->cx == cx) {
                    cf = f, cw = w;
                    return true;
                }
            }
        }
    }
    return false;
}

static void processError(JSContext * cx);
static void uptrace(JSContext * cx, JSValueConst node);
static bool jsCheckAndThrow(JSContext * cx);
#define jsInterruptCheck(cx) if(jsCheckAndThrow(cx)) return JS_EXCEPTION
static Tag *tagFromObject(JSContext *cx, JSValueConst v);
static int run_function_onearg(JSContext *cx, JSValueConst parent, const char *name, JSValueConst child);
static bool run_event(JSContext *cx, JSValueConst obj, const char *evname);

// The level 0 functions live right next to the engine, and in the interest
// of encapsulation, they should not be called outside of this file.
// Thus they are static.
// Some wrappers around these end in _t, with a tag argument,
// and these are global and can be called from outside.
// Other wrappers end in _win for window or _doc for document.

// determine the type of the element managed by JSValue
static enum ej_proptype top_proptype(JSContext *cx, JSValueConst v)
{
	double d;
	int n;
	if(JS_IsNull(v))
		return EJ_PROP_NULL;
	if(JS_IsArray(v))
		return EJ_PROP_ARRAY;
	if(JS_IsFunction(cx, v))
		return EJ_PROP_FUNCTION;
	if(JS_IsBool(v))
		return EJ_PROP_BOOL;
	if(JS_IsNumber(v)) {
		JS_ToFloat64(cx, &d, v);
		n = d;
		return (n == d ? EJ_PROP_INT : EJ_PROP_FLOAT);
	}
	if(JS_IsString(v))
		return EJ_PROP_STRING;
	if(JS_IsObject(v))
		return EJ_PROP_OBJECT;
	return EJ_PROP_NONE; // don't know
}

static enum ej_proptype typeof_property(JSContext *cx, JSValueConst parent, const char *name)
{
	JSValue v = JS_GetPropertyStr(cx, parent, name);
	enum ej_proptype l = top_proptype(cx, v);
	JS_Release(v);
	return l;
}

enum ej_proptype typeof_property_t(const Tag *t, const char *name)
{
if(!t->jslink || !allowJS)
return EJ_PROP_NONE;
return typeof_property(t->f0->cx, *((JSValue*)t->jv), name);
}

// Return a property as a string, if it is
// string compatible. The string is allocated, free it when done.
static char *get_property_string(JSContext *cx, JSValueConst parent, const char *name)
{
    JSValue v = JS_GetPropertyStr(cx, parent, name);
    const char *s;
    char *s0 = NULL;
    enum ej_proptype proptype = top_proptype(cx, v);
    if (proptype != EJ_PROP_NONE) {
        s = JS_ToCString(cx, v);
        s0 = cloneString(s);
        JS_ReleaseString(s);
        if (!s0) s0 = emptyString;
    }
    JS_Release(v);
    return s0;
}

char *get_property_string_t(const Tag *t, const char *name)
{
if(!t->jslink || !allowJS)
return 0;
return get_property_string(t->f0->cx, *((JSValue*)t->jv), name);
}

static bool get_property_bool(JSContext *cx, JSValue parent, const char *name)
{
	JSValue v = JS_GetPropertyStr(cx, parent, name);
	bool b = false;
	if(JS_IsBool(v))
		b = JS_ToBool(cx, v);
	if(JS_IsNumber(v)) {
// 0 is false all others are true.
		int32_t n = 0;
		JS_ToInt32(cx, &n, v);
		b = !!n;
	}
	JS_Release(v);
	return b;
}

bool get_property_bool_t(const Tag *t, const char *name)
{
if(!t->jslink || !allowJS)
return false;
return get_property_bool(t->f0->cx, *((JSValue*)t->jv), name);
}

static int get_property_number(JSContext *cx, JSValueConst parent, const char *name)
{
    JSValue v = JS_GetPropertyStr(cx, parent, name);
    int32_t n = -1;
    if(JS_IsNumber(v))
// This will truncate if the number is floating point, I think
        JS_ToInt32(cx, &n, v);
    JS_Release(v);
    return n;
}

int get_property_number_t(const Tag *t, const char *name)
{
    if(!t->jslink || !allowJS) return -1;
    return get_property_number(t->f0->cx, *((JSValue*)t->jv), name);
}

// This returns 0 if there is no such property, or it isn't an object.
// should this return 0 for null, which is tehcnically an object?
// How bout function or array?
// The object returned is a duplicate and must be freed.
static JSValue get_property_object(JSContext *cx, JSValueConst parent, const char *name)
{
	JSValue v = JS_GetPropertyStr(cx, parent, name);
	if(JS_IsObject(v))
		return v;
	JS_Release(v);
	return JS_UNDEFINED;
}

// return -1 for error
static int get_arraylength(JSContext *cx, JSValueConst a)
{
	if(!JS_IsArray(a))
		return -1;
	return get_property_number(cx, a, "length");
}

// quick seems to have no direct way to access a.length or a[i],
// so I just access a[7] like 7 is a property, and hope it works.
static JSValue get_array_element_object(JSContext *cx, JSValue parent, int idx)
{
	JSAtom a = JS_NewAtomUInt32(cx, idx);
	JSValue v = JS_GetProperty(cx, parent, a);
	JS_FreeAtom(cx, a);
	return v;
}

/* Get the url from a url object, special wrapper.
 * Owner object is passed, look for obj.href, obj.src, or obj.action.
 * Return that if it's a string, or its member href if it is a url.
 * The result, coming from get_property_string, is allocated. */
static char *get_property_url(JSContext *cx, JSValueConst owner, bool action)
{
	enum ej_proptype mtype; // member type
	JSValue uo = JS_UNDEFINED; // url object
	char *s;
	if (action) {
		mtype = typeof_property(cx, owner, "action");
		if (mtype == EJ_PROP_STRING)
			return get_property_string(cx, owner, "action");
		if (mtype != EJ_PROP_OBJECT)
			return 0;
		uo = get_property_object(cx, owner, "action");
	} else {
		mtype = typeof_property(cx, owner, "href");
		if (mtype == EJ_PROP_STRING)
			return get_property_string(cx, owner, "href");
		if (mtype == EJ_PROP_OBJECT)
			uo = get_property_object(cx, owner, "href");
		else if (mtype)
			return 0;
		if (JS_IsUndefined(uo)) {
			mtype = typeof_property(cx, owner, "src");
			if (mtype == EJ_PROP_STRING)
				return get_property_string(cx, owner, "src");
			if (mtype == EJ_PROP_OBJECT)
				uo = get_property_object(cx, owner, "src");
		}
	}
	if (JS_IsUndefined(uo))
		return 0;
// Don't use href$val, that's our baby, and lots of websites overload the URL
// class with their own, which doesn't have the internal workings of ours.
	s = get_property_string(cx, uo, "href");
	JS_Release(uo);
	return s;
}

char *get_property_url_t(const Tag *t, bool action)
{
if(!t->jslink || !allowJS)
return 0;
return get_property_url(t->f0->cx, *((JSValue*)t->jv), action);
}

char *get_style_string_t(const Tag *t, const char *name)
{
	JSContext *cx = t->f0->cx;
	JSValue so; // style object
	char *result;
	if(!t->jslink || !allowJS)
		return 0;
	so = get_property_object(cx, *((JSValue*)t->jv), "style$2");
	if(JS_IsUndefined(so))
		return 0;
	result = get_property_string(cx, so, name);
	JS_Release(so);
	return result;
}

static JSValue nat_set_innerHTML(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    jsInterruptCheck(cx);
    const char *h = JS_ToCString(cx, argv[1]);
    Tag *t = tagFromObject(cx, argv[0]);
    if(t) {
        html_from_setter(t, h);
    } else {
        debugPrint(1, "innerHTML finds no tag, cannot parse");
    }
    JS_ReleaseString(h);
    (void) this;
    (void) argc;
    return JS_UNDEFINED;
}

static JSValue nat_set_value(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	debugPrint(5, "setter v in");
    Tag *t = tagFromObject(cx, argv[0]);
    if(t) {
        const char *h = JS_ToCString(cx, argv[1]);
        char *k = cloneString(h); // our own copy
        JS_ReleaseString(h);
        debugPrint(4, "value tag %d=%s", t->seqno, k);
        if(t->itype != INP_TA || t->lic < 0)
            prepareForField(k);
        domSetsTagValue(t, k);
        nzFree(k);
    }
    debugPrint(5, "setter v out");
    (void) argc;
    (void) this;
    return JS_UNDEFINED;
}

static void set_property_string(JSContext *cx, JSValueConst parent, const char *name,
			    const char *value)
{
    const char *altname = 0;
    if (stringEqual(name, "value")) {
        // from C, we don't go through the value setter function
        // check for input or textarea
        JSValue dc = JS_GetPropertyStr(cx, parent, "dom$class");
        const char *dcs = JS_ToCString(cx, dc);
        if(stringEqual(dcs, "HTMLInputElement") ||
        stringEqual(dcs, "HTMLTextAreaElement"))
            altname = "val$ue";
        JS_ReleaseString(dcs);
        JS_Release(dc);
    }
    if (!value) value = emptyString;
    JS_SetPropertyStr(cx, parent, (altname ? altname : name), JS_NewString(cx, value));
}

void set_property_string_t(const Tag *t, const char *name, const char * v)
{
	if(!t->jslink || !allowJS)
		return;
	set_property_string(t->f0->cx, *((JSValue*)t->jv), name, v);
}

void set_property_string_win(const Frame *f, const char *name, const char *v)
{
	set_property_string(f->cx, *((JSValue*)f->winobj), name, v);
}

void set_property_string_doc(const Frame *f, const char *name, const char *v)
{
	set_property_string(f->cx, *((JSValue*)f->docobj), name, v);
}

// define property as a string but make it not enumerable
static void define_hidden_property_string(JSContext *cx, JSValueConst parent, const char *name,
			    const char *value)
{
	if (!value)
		value = emptyString;
	JS_DefinePropertyValueStr(cx, parent, name,
	JS_NewString(cx, value),
	JS_PROP_WRITABLE|JS_PROP_CONFIGURABLE);
}

void define_hidden_property_string_t(const Tag *t, const char *name, const char * v)
{
	if(!t->jslink || !allowJS)
		return;
	define_hidden_property_string(t->f0->cx, *((JSValue*)t->jv), name, v);
}

static void set_property_bool(JSContext *cx, JSValueConst parent, const char *name, bool n)
{
	JS_SetPropertyStr(cx, parent, name, JS_NewBool(cx, n));
}

void set_property_bool_t(const Tag *t, const char *name, bool v)
{
	if(!t->jslink || !allowJS)
		return;
	set_property_bool(t->f0->cx, *((JSValue*)t->jv), name, v);
}

void set_property_bool_win(const Frame *f, const char *name, bool v)
{
	set_property_bool(f->cx, *((JSValue*)f->winobj), name, v);
}

void set_property_bool_doc(const Frame *f, const char *name, bool v)
{
	set_property_bool(f->cx, *((JSValue*)f->docobj), name, v);
}

static void set_property_object(JSContext *cx, JSValueConst parent, const char *name, JSValueConst child);
void set_property_object_doc(const Frame *f, const char *name, const Tag *t2)
{
	if (!allowJS || !t2->jslink)
		return;
	set_property_object(f->cx, *((JSValue*)f->docobj), name, *((JSValue*)t2->jv));
}

static void set_property_number(JSContext *cx, JSValueConst parent, const char *name, int n)
{
	JS_SetPropertyStr(cx, parent, name, JS_NewInt32(cx, n));
}

void set_property_number_t(const Tag *t, const char *name, int v)
{
	if(!t->jslink || !allowJS)
		return;
	set_property_number(t->f0->cx, *((JSValue*)t->jv), name, v);
}

// the next two functions duplicate the object value;
// you are still responsible for the original.
static void set_property_object(JSContext *cx, JSValueConst parent, const char *name, JSValueConst child)
{
	JS_SetPropertyStr(cx, parent, name, JS_DupValue(cx, child));
}

void set_property_object_t(const Tag *t, const char *name, const Tag *t2)
{
	if (!allowJS || !t->jslink || !t2->jslink)
		return;
	set_property_object(t->f0->cx, *((JSValue*)t->jv), name, *((JSValue*)t2->jv));
}

static void set_array_element_object(JSContext *cx, JSValueConst parent, int idx, JSValueConst child)
{
	JSAtom a = JS_NewAtomUInt32(cx, idx);
	JS_SetProperty(cx, parent, a, JS_DupValue(cx, child));
	JS_FreeAtom(cx, a);
}

static void delete_property(JSContext *cx, JSValueConst parent, const char *name)
{
	JSAtom a = JS_NewAtom(cx, name);
	JS_DeleteProperty(cx, parent, a, 0);
	JS_FreeAtom(cx, a);
}

void delete_property_t(const Tag *t, const char *name)
{
	if(!t->jslink || !allowJS)
		return;
	delete_property(t->f0->cx, *((JSValue*)t->jv), name);
}

void delete_property_win(const Frame *f, const char *name)
{
	if(!f->jslink || !allowJS)
		return;
	delete_property(f->cx, *((JSValue*)f->winobj), name);
}

void delete_property_doc(const Frame *f, const char *name)
{
	if(!f->jslink || !allowJS)
		return;
	delete_property(f->cx, *((JSValue*)f->docobj), name);
}

// The instantiate function takes an optional parent and name,
// to hand the instantiated thing on, if you wish.
// This is part convenience and part legacy.
static JSValue instantiate(JSContext *cx, JSValueConst parent, const char *name,
			  const char *classname)
{
	JSValue o; // the new object
	if (!classname) {
		debugPrint(5, "new Object");
		o = JS_NewObject(cx);
	} else {
		debugPrint(5, "new %s", classname);
		JSValue g= *(JSValue*)cf->winobj;
		JSValue v, l[1];
		v = JS_GetPropertyStr(cx, g, classname);
		if(!JS_IsFunction(cx, v)) {
			debugPrint(3, "no such class %s", classname);
			JS_Release(v);
			return JS_UNDEFINED;
		}
// l, the array of args, isn't initialized to anything,
// but we are passing 0 for argc, so it shouldn't even look at l.
		o = JS_CallConstructor(cx, v, 0, l);
		JS_Release(v);
		if(JS_IsException(o)) {
			if (intFlag)
				i_puts(MSG_Interrupted);
			processError(cx);
			debugPrint(3, "failure on new %s()", classname);
			uptrace(cx, parent);
			JS_Release(o);
			return JS_UNDEFINED;
		}
	}
	if(name)
		set_property_object(cx, parent, name, o);
	return o;
}

static JSValue instantiate_array_element(JSContext *cx, JSValueConst parent, int idx,
					const char *classname)
{
	JSValue o; // the new object
	if (!classname) {
		o = JS_NewObject(cx);
		debugPrint(5, "new Object for %d", idx);
	} else {
		debugPrint(5, "new %s for %d", classname, idx);
		JSValue g = *(JSValue*)cf->winobj;
		JSValue v, l[1];
		v = JS_GetPropertyStr(cx, g, classname);
		if(!JS_IsFunction(cx, v)) {
			debugPrint(3, "no such class %s", classname);
			JS_Release(v);
			return JS_UNDEFINED;
		}
		o = JS_CallConstructor(cx, v, 0, l);
		JS_Release(v);
		if(JS_IsException(o)) {
			if (intFlag)
				i_puts(MSG_Interrupted);
			processError(cx);
			debugPrint(3, "failure on new %s()", classname);
			uptrace(cx, parent);
			JS_Release(o);
			return JS_UNDEFINED;
		}
	}
// we should always have parent and idx here.
	set_array_element_object(cx, parent, idx, o);
	return o;
}

/*********************************************************************
Instantiate a class based on a nonstandard html tag. Could be a custom element.
this is much easier in js, so call upon a js function.
This is a function we write: findClass4Tag().
If the class name doesn't look like a custom element,
then just call instantiate() above, with the default class HTMLElement.
*********************************************************************/

static JSValue instantiate_custom(JSContext *cx, JSValueConst parent,
			  const char *classname)
{
    const char *s;
    char c;
    bool hyphen = false;
// check classname for custom pattern
    for(s = classname; (c = *s); ++s) {
        if(c == '-') {
            if(s > classname && s[-1] != c &&
            s[1] && s[1] != '-')
                hyphen = true;
            continue;
        }
        if(!isalnum(c)) break;
    }
    if(c || !hyphen)
        return instantiate(cx, parent, 0, "HTMLElement");

    JSValue res, l[2];
    JSValue g = *(JSValue*)cf->winobj;
    JSAtom a = JS_NewAtom(cx, "findClass4Tag");
    l[0] = JS_NewString(cx, classname);
    l[1] = parent;
    res = JS_Invoke(cx, g, a, 2, l);
    JS_FreeAtom(cx, a);
    JS_Release(l[0]);
    return res;
}

/*********************************************************************
No arguments; returns abool.
This function is typically used for handlers: onclick, onchange, onsubmit, onload, etc.
The return value is sometimes significant.
If a hyperlink has an onclick function, and said function returns false,
the hyperlink is not followed.
If onsubmit returns false the form does not submit.
And yet this opens a can of worms. Here is my default behavior for corner cases.
I generally want the browser to continue, unless the function
explicitly says false.
Edbrowse should do as much as it can for the casual user.
Javascript function returns boolean. Pass this value back.
Function returns number. nonzero is true and zero is false.
Function returns a bogus type like object. true
Function returns undefined. true
Function doesn't exist. false.
Function encounters an error during execution. false.
*********************************************************************/

static bool run_function_bool(JSContext *cx, JSValueConst parent, const char *name)
{
	int dbl = 3; // debug level to print debug messages
	int32_t seqno = -1;
		JSValue v, r, l[1];

    // don't print timer in and out unless debug >= 4
    if (stringEqual(name, "ontimer")) {
        dbl = 4;
        v = JS_GetPropertyStr(cx, parent, "tsn");
        if(JS_IsNumber(v))
            JS_ToInt32(cx, &seqno, v);
        JS_Release(v);
    }
    // other functions we might not want to see at debug 3
    static const char * const db4list[] = {
      "markAllCollections", "cssGather0",
      "eb$qs$start", "frames$rebuild", 0};
    if(stringInList(db4list, name) >= 0)
        dbl = 4;
    if(stringEqual(name, "onmessage$$running"))
        dbl = 9;

    if(cx != cf->cx) {
        JSValue g = JS_GetGlobalObject(cx);
        int running_ctx = get_property_number(cx, g, "eb$ctx");
        JS_Release(g);
        debugPrint(dbl,
          "running function %s in context %d but current context is %d",
          name, running_ctx, cf->gsn);
        // run it anyways and hope we know what we're doing
    }

    v = JS_GetPropertyStr(cx, parent, name);
	if(!JS_IsFunction(cx, v)) {
		debugPrint(3, "no such function %s", name);
		JS_Release(v);
		return false;
	}
	if (seqno > 0) {
	    debugPrint(dbl, "exec %s timer %d context %d", name, seqno, cf->gsn);
	    // the timer object is our mythical creation, and shouldn't be "this"
	    JSValue g = JS_GetGlobalObject(cx);
	    JSValue args = get_property_object(cx, parent, "args");
	    int argc = get_arraylength(cx, args);
	    if (argc < 0) argc = 0;
	    JSValue *argv = argc ? allocMem(argc * sizeof(JSValue)) : NULL;
	    for (int i = 0; i < argc; ++i)
	        argv[i] = get_array_element_object(cx, args, i);
	    r = JS_Call(cx, v, g, argc, argv);
	    for (int i = 0; i < argc; ++i)
	        JS_Release(argv[i]);
	    nzFree(argv);
	    JS_Release(args);
	    JS_Release(g);
	} else {
	    debugPrint(dbl, "exec %s", name);
	    r = JS_Call(cx, v, parent, 0, l);
	}
	JS_Release(v);
	if(!JS_IsException(r)) {
		bool rc = false;
		debugPrint(dbl, "exec complete");
		if(JS_IsBool(r))
			rc = JS_ToBool(cx, r);
		if(JS_IsNumber(r)) {
			int32_t n = 1;
			JS_ToInt32(cx, &n, r);
			rc = !!n;
		}
		JS_Release(r);
		return rc;
	}
// error in execution
	if (intFlag)
		i_puts(MSG_Interrupted);
	processError(cx);
	debugPrint(3, "failure on %s()", name);
	uptrace(cx, parent);
	debugPrint(3, "exec complete");
	JS_Release(r);
	return false;
}

bool run_function_bool_t(const Tag *t, const char *name)
{
	if (!allowJS || !t->jslink)
		return false;
	return run_function_bool(t->f0->cx, *((JSValue*)t->jv), name);
}

bool run_function_bool_win(const Frame *f, const char *name)
{
	if (!allowJS || !f->jslink)
		return false;
	return run_function_bool(f->cx, *((JSValue*)f->winobj), name);
}

void run_ontimer(const Frame *f, const char *backlink)
{
	JSContext *cx = f->cx;
// timer object from its backlink
	JSValue to = get_property_object(cx, *((JSValue*)f->winobj), backlink);
	if(JS_IsUndefined(to)) {
		debugPrint(3, "could not find timer backlink %s in context %d", backlink, f->gsn);
		return;
	}
	run_function_bool(cx, to, "ontimer");
	JS_Release(to);
}

// The single argument to the function has to be an object.
// Returns -1 if the return is not int or bool
static int run_function_onearg(JSContext *cx, JSValueConst parent, const char *name, JSValueConst child)
{
		JSValue v, r, l[1];
	v = JS_GetPropertyStr(cx, parent, name);
	if(!JS_IsFunction(cx, v)) {
		debugPrint(3, "no such function %s", name);
		JS_Release(v);
		return -1;
	}
	l[0] = child;
	r = JS_Call(cx, v, parent, 1, l);
	JS_Release(v);
	if(!JS_IsException(r)) {
		int rc = -1;
		int32_t n = -1;
		if(JS_IsBool(r))
			rc = JS_ToBool(cx, r);
		if(JS_IsNumber(r)) {
			JS_ToInt32(cx, &n, r);
			rc = n;
		}
		JS_Release(r);
		return rc;
	}
// error in execution
	if (intFlag)
		i_puts(MSG_Interrupted);
	processError(cx);
	debugPrint(3, "failure on %s(obj)", name);
	uptrace(cx, parent);
	JS_Release(r);
	return -1;
}

int run_function_onearg_t(const Tag *t, const char *name, const Tag *t2)
{
	if (!allowJS || !t->jslink || !t2->jslink)
		return -1;
	return run_function_onearg(t->f0->cx, *((JSValue*)t->jv), name, *((JSValue*)t2->jv));
}

int run_function_onearg_win(const Frame *f, const char *name, const Tag *t2)
{
	if (!allowJS || !f->jslink || !t2->jslink)
		return -1;
	return run_function_onearg(f->cx, *((JSValue*)f->winobj), name, *((JSValue*)t2->jv));
}

int run_function_onearg_doc(const Frame *f, const char *name, const Tag *t2)
{
	if (!allowJS || !f->jslink || !t2->jslink)
		return -1;
	return run_function_onearg(f->cx, *((JSValue*)f->docobj), name, *((JSValue*)t2->jv));
}

// The single argument to the function has to be a string.
static void run_function_onestring(JSContext *cx, JSValueConst parent, const char *name,
				const char *s)
{
	JSValue v, r, l[1];
	v = JS_GetPropertyStr(cx, parent, name);
	if(!JS_IsFunction(cx, v)) {
		debugPrint(3, "no such function %s", name);
		JS_Release(v);
		return;
	}
	l[0] = JS_NewString(cx, s);
	r = JS_Call(cx, v, parent, 1, l);
	JS_Release(v);
	JS_Release(l[0]);
	if(!JS_IsException(r)) {
		JS_Release(r);
		return;
	}
// error in execution
	if (intFlag)
		i_puts(MSG_Interrupted);
	processError(cx);
	debugPrint(3, "failure on %s(%s)", name, s);
	uptrace(cx, parent);
	JS_Release(r);
}

void run_function_onestring_t(const Tag *t, const char *name, const char *s)
{
	if (!allowJS || !t->jslink)
		return;
	run_function_onestring(t->f0->cx, *((JSValue*)t->jv), name, s);
}

static char *run_function_onestring1(JSContext *cx, JSValueConst parent, const char *name,
				const char *s)
{
	JSValue v, r, l[1];
	v = JS_GetPropertyStr(cx, parent, name);
	if(!JS_IsFunction(cx, v)) {
		debugPrint(3, "no such function %s", name);
		JS_Release(v);
		return 0;
	}
	l[0] = JS_NewString(cx, s);
	r = JS_Call(cx, v, parent, 1, l);
	JS_Release(v);
	JS_Release(l[0]);
	if(!JS_IsException(r)) {
		char *result = 0;
	enum ej_proptype proptype = top_proptype(cx, r);
// This is used to call getAttribute, thus the return should be
// a string or something reasonably interpreted as a string.
		if(proptype >= EJ_PROP_STRING && proptype <= EJ_PROP_FLOAT) {
			const char *s = JS_ToCString(cx, r);
			if(s) // should always happen, even the empty string
				result = cloneString(s);
			JS_ReleaseString(s);
		}
		JS_Release(r);
		return result;
	}
// error in execution
	if (intFlag)
		i_puts(MSG_Interrupted);
	processError(cx);
	debugPrint(3, "failure on %s(%s)", name, s);
	uptrace(cx, parent);
	JS_Release(r);
	return 0;
}

char *run_function_onestring1_t(const Tag *t, const char *name, const char *s)
{
	if (!allowJS || !t->jslink)
		return 0;
	return run_function_onestring1(t->f0->cx, *((JSValue*)t->jv), name, s);
}

// The arguments to the function have to be strings.
static void run_function_twostring(JSContext *cx, JSValueConst parent, const char *name,
				const char *s1, const char *s2)
{
	JSValue v, r, l[2];
	v = JS_GetPropertyStr(cx, parent, name);
	if(!JS_IsFunction(cx, v)) {
		debugPrint(3, "no such function %s", name);
		JS_Release(v);
		return;
	}
	l[0] = JS_NewString(cx, s1);
	l[1] = JS_NewString(cx, s2);
	r = JS_Call(cx, v, parent, 2, l);
	JS_Release(v);
	JS_Release(l[0]);
	JS_Release(l[1]);
	if(!JS_IsException(r)) {
		JS_Release(r);
		return;
	}
// error in execution
	if (intFlag)
		i_puts(MSG_Interrupted);
	processError(cx);
	debugPrint(3, "failure on %s(%s,%s)", name, s1, s2);
	uptrace(cx, parent);
	JS_Release(r);
}

void run_function_twostring_t(const Tag *t, const char *name, const char *s1, const char *s2)
{
	if (!allowJS || !t->jslink)
		return;
	run_function_twostring(t->f0->cx, *((JSValue*)t->jv), name, s1, s2);
}

void run_function_onestring_win(const Frame *f, const char *name, const char *s)
{
	if (!allowJS || !f->jslink)
		return;
	run_function_onestring(f->cx, *((JSValue*)f->winobj), name, s);
}

static 	const char *bp_string =
    ";(function(arg$,l$ne){if(l$ne) alert('break at line ' + l$ne); while(true){var res = prompt('bp'); if(!res) continue; if(res === '.') break; try { res = window.eval(res); alert(res); } catch(e) { alert(e.toString()); }}}).call(this,(typeof arguments=='object'?arguments:[]),\"";
static 	const char *trace_string =
    ";(function(arg$,l$ne){ var t$t=trace$ch(l$ne); if(t$t == 0) return; if(t$t == 1) { alert3(step$val); return; } alert('break at line ' + step$val); while(true){var res = prompt('bp'); if(!res) continue; if(res === '.') break; try { res = window.eval(res); alert(res); } catch(e) { alert(e.toString()); }}}).call(this,(typeof arguments=='object'?arguments:[]),\"";
static bool scriptResultTruncated;
static char *run_script(JSContext *cx, const char *s)
{
    char *result = NULL;
    JSValue r;
    char *s2 = NULL;
    const char *s3;
    int commapresent;
    const char *next_trace = strstr(s, "trace@(");
    const char *next_bp = strstr(s, "bp@(");
    scriptResultTruncated = false;

// special debugging code to replace bp@ and trace@ with expanded macros.
// Warning: breakpoints and tracing can change the flow of execution
// in unusual cases, e.g. when a js verifyer checks f.toString(),
// and of course it will be very different with the debugging stuff in it.
    if(next_trace || next_bp) {
        const int trace_string_l = strlen(trace_string);
        const int bp_string_l = strlen(bp_string);
        int l;
        const char *u, *v1, *v2;
        s2 = initString(&l);
        u = s;
        while (true) {
            v1 = next_trace, v2 = next_bp;
            if (v1 && v2 && v2 < v1) v1 = v2;
            if (!v1) v1 = v2;
            if (!v1) break;
            stringAndBytes(&s2, &l, u, v1 - u);

// The macros for bp and trace start and end with ;
// That keeps them separate from what goes on around them.
// But it also makes it impossible to write exp,exp,bp@(huh),exp
// watch for comma on either side, and if so, omit the ;

            while(l && s2[l-1] == ' ') s2[--l] = 0;
            commapresent = (l && s2[l-1] == ',');
            if(*v1 == 'b') {
                stringAndBytes(&s2, &l, bp_string + commapresent,
                bp_string_l - commapresent);
                next_bp = strstr(v1 + 4, "bp@(");
            } else {
                stringAndBytes(&s2, &l, trace_string + commapresent,
                trace_string_l - commapresent);
                next_trace = strstr(v1 + 7, "trace@(");
            }

// paste in the argument to bp@(x) or trace@(x)
            v1 = strchr(v1, '(') + 1;
            v2 = strchr(v1, ')');
            stringAndBytes(&s2, &l, v1, v2 - v1);
            stringAndBytes(&s2, &l, "\");", 3);
            u = ++v2;
            while(*u == ' ') ++u;
// commapresent on the other side, don't need trailing ;
            if(*u == ',' || *u == ';') s2[--l] = 0;

        }
        stringAndString(&s2, &l, u);
        debugPrint(3, "trace expanded");
    }

    s3 = (s2 ? s2 : s);
    r = JS_Eval(cx, s3, strlen(s3),
        (jsSourceFile ? jsSourceFile : "internal"), js_eval_flag);
    nzFree(s2);
    if (intFlag) i_puts(MSG_Interrupted);
    if (!JS_IsException(r)) {
        size_t ilen; // internal length of the string
        s = JS_ToCStringLen(cx, &ilen, r);
        if(s) {
            result = cloneString(s);
            if(ilen > strlen(s)) scriptResultTruncated = true;
            JS_ReleaseString(s);
        }
    } else processError(cx);
    JS_Release(r);
    return result;
}

/*********************************************************************
Modules. A script of type module can import other modules, by name.
quickjs asks us to turn that name into a url, and then to fetch it.
The module's name, as quickjs knows it, is its url, and that is the base for
whatever it imports in turn.
Finding the url is done in javascript, eb$resolveModule() in startwindow.js,
because that includes the import map, if the page has one.
*********************************************************************/

static char *eb_module_normalize(JSContext *cx, const char *base,
const char *name, void *opaque)
{
	char *r = 0, *js;
	JSValue g = JS_GetGlobalObject(cx);
	JSValue f = JS_GetPropertyStr(cx, g, "eb$resolveModule");
	(void) opaque;
	if(JS_IsFunction(cx, f)) {
		JSValue l[2], v;
		l[0] = JS_NewString(cx, base);
		l[1] = JS_NewString(cx, name);
		v = JS_Call(cx, f, g, 2, l);
		JS_Release(l[0]);
		JS_Release(l[1]);
		if(JS_IsString(v)) {
			const char *z = JS_ToCString(cx, v);
			if(z) r = cloneString(z);
			JS_ReleaseString(z);
		} else if(JS_IsException(v)) {
// don't leave the exception pending, the fallback below will do
			JS_Release(JS_GetException(cx));
		}
		JS_Release(v);
	}
	JS_Release(f);
	JS_Release(g);
	if(!r) r = resolveURL(base, name);
	debugPrint(4, "module %s from %s is %s", name, base, r);
	js = js_strdup(cx, r);
	nzFree(r);
	return js;
}

// import.meta.url is the url of the module
static void set_module_url(JSContext *cx, JSValueConst fv, const char *url)
{
	JSModuleDef *m = JS_VALUE_GET_PTR(fv);
	JSValue meta = JS_GetImportMeta(cx, m);
	if(JS_IsObject(meta))
		JS_DefinePropertyValueStr(cx, meta, "url", JS_NewString(cx, url),
		JS_PROP_C_W_E);
	JS_Release(meta);
}

static JSModuleDef *eb_module_loader(JSContext *cx, const char *name, void *opaque)
{
	char *buf = 0, *u8;
	int len = 0;
	JSValue fv;
	JSModuleDef *m;
	(void) opaque;
	debugPrint(3, "module source %s", name);
	if(isDataURI(name)) {
		char *mediatype = 0;
		if(!parseDataURI(name, &mediatype, &buf, &len)) buf = 0;
		nzFree(mediatype);
	} else if(isURL(name)) {
		struct i_get g;
		const char *prot = getProtURL(name);
		if(prot && (!strcmp(prot, "http") || !strcmp(prot, "https"))) {
			if (!curlActive) {
				eb_curl_global_init();
				cookiesFromJar();
				setupEdbrowseCache();
			}
			memset(&g, 0, sizeof(g));
			g.thisfile = cf->fileName;
			g.uriEncoded = true;
			g.url = name;
			if(httpConnect(&g) && g.code == 200)
				buf = g.buffer, len = g.length;
			else
				nzFree(g.buffer);
			nzFree(g.cfn);
			nzFree(g.referrer);
		}
	} else {
		char *h = cloneString(name);
		unpercentString(h);
		if(!fileIntoMemory(h, &buf, &len, 0)) buf = 0;
		nzFree(h);
	}
	if(!buf) {
		JS_ThrowReferenceError(cx, "could not load module '%s'", name);
		return NULL;
	}
	u8 = force_utf8(buf, len);
	if(u8) nzFree(buf), buf = u8;
	fv = JS_Eval(cx, buf, strlen(buf), name,
	JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
	nzFree(buf);
	if(JS_IsException(fv)) return NULL;
	set_module_url(cx, fv, name);
	m = JS_VALUE_GET_PTR(fv);
	JS_Release(fv);
	return m;
}

// execute script.text code; more efficient than the above.
void jsRunData(const Tag *t, const char *filename, int lineno, bool is_module)
{
    JSValue v;
    const char *s;
    JSContext *cx;
    if (!allowJS || !t->jslink) return;
    debugPrint(5, "> script:");
    cx = t->f0->cx;
    jsSourceFile = filename;
    jsLineno = lineno;
    if (is_module) js_eval_flag = JS_EVAL_TYPE_MODULE;
    v = JS_GetPropertyStr(cx, *((JSValue*)t->jv), "text");
    if(!JS_IsString(v)) { // no data
        jsSourceFile = 0;
        JS_Release(v);
        return;
    }
    s = JS_ToCString(cx, v);
    if (!s || !*s) {
        jsSourceFile = 0;
        JS_ReleaseString(s);
        JS_Release(v);
        return;
    }
    // have to set currentScript
    JS_SetPropertyStr(cx, *((JSValue*)t->f0->docobj), "currentScript", JS_DupValue(cx, *((JSValue*)t->jv)));
    // defer to the earlier routine if there are breakpoints
    if (strstr(s, "bp@(") || strstr(s, "trace@(")) {
        char *result = run_script(cx, s);
        nzFree(result);
    } else {
        JSValue r;
        if (is_module) {
// The name of a module is its url, so that its imports can be found.
            const Frame *f = t->f0;
            const char *base = f->hbase ? f->hbase : f->fileName;
            char *url = (t->href && *t->href) ? resolveURL(base, t->href) :
            cloneString(base ? base : "internal");
            r = JS_Eval(cx, s, strlen(s), url,
            JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
            if (!JS_IsException(r)) {
                set_module_url(cx, r, url);
                r = JS_EvalFunction(cx, r);
// A module returns a promise. If the module threw an error then the promise
// is rejected, and nobody is listening, so we report the error here.
                if (JS_PromiseState(cx, r) == JS_PROMISE_REJECTED) {
                    JSValue reason = JS_PromiseResult(cx, r);
                    JS_Release(r);
                    r = JS_Throw(cx, reason);
                }
            }
            nzFree(url);
        } else
        r = JS_Eval(cx, s, strlen(s),
        (jsSourceFile ? jsSourceFile : "internal"), js_eval_flag);
        if (intFlag) i_puts(MSG_Interrupted);
        if(JS_IsException(r))
            processError(cx);
        JS_Release(r);
    }
    JS_ReleaseString(s);
    JS_Release(v);
    jsSourceFile = NULL;
    js_eval_flag = JS_EVAL_TYPE_GLOBAL;
    delete_property(cx, *((JSValue*)t->f0->docobj), "currentScript");

// onload handler? Should this run even if the script fails?
// Right now it does.
// The script could be removed, replaced by other nodes by innerHTML.
    if (t->jslink && t->href && t->href[0])
        run_event(cx, *((JSValue*)t->jv), "onload");
    debugPrint(5, "< ok");
}

// Run some javascript code under the named object, usually window.
// Pass the return value of the script back as a string.
static char *jsRunScriptResult(const Frame *f, const char *str,
const char *filename, int lineno)
{
    char *result;
    if (!allowJS || !f->jslink) return NULL;
    if (!str || !str[0]) return NULL;
    debugPrint(5, "> script:");
    jsSourceFile = filename;
    jsLineno = lineno;
    result = run_script(f->cx, str);
    jsSourceFile = NULL;
    debugPrint(5, "< ok");
    return result;
}

/* like the above but throw away the result */
void jsRunScriptWin(const char *str, const char *filename, int lineno)
{
    nzFree(jsRunScriptResult(cf, str, filename, lineno));
}

void jsRunScript_t(const Tag *t, const char *str, const char *filename, int lineno)
{
    nzFree(jsRunScriptResult(t->f0, str, filename, lineno));
}

char *jsRunScriptWinResult(const char *str, const char *filename, int lineno)
{
    char *result =  jsRunScriptResult(cf, str, filename, lineno);
// so far this is only used from jdb,  expression or expression ^> file,
// so it makes sense to print this at db1, maybe even db0
    if(scriptResultTruncated) debugPrint(1, "script returns string with embedded null bytes, the result may be truncated");
    return result;
}

static JSValue create_event(JSContext *cx, JSValueConst parent, const char *evname)
{
	JSValue e;
	const char *evname1 = evname;
	if (evname[0] == 'o' && evname[1] == 'n')
		evname1 += 2;
// A click is a pointer event, even when no pointer made it.
	if (stringEqual(evname1, "click"))
		e = instantiate(cx, parent, 0, "PointerEvent");
	else if (stringEqual(evname1, "dblclick"))
		e = instantiate(cx, parent, 0, "MouseEvent");
	else
		e = instantiate(cx, parent, 0, "Event");
	set_property_string(cx, e, "type", evname1);
// This event comes from edbrowse, not from a script.
	set_property_bool(cx, e, "isTrusted", true);
// These pass out of a shadow tree, change and submit and others do not.
	if (stringEqual(evname1, "click") || stringEqual(evname1, "dblclick") ||
	stringEqual(evname1, "input") || stringEqual(evname1, "focus") ||
	stringEqual(evname1, "blur"))
		set_property_bool(cx, e, "composed", true);
// A click without a pointer has this id.
	if (stringEqual(evname1, "click"))
		set_property_number(cx, e, "pointerId", -1);
	return e;
}

// Run a non-capturing, non-bubbling event
static bool run_event(JSContext *cx, JSValueConst obj, const char *evname)
{
    int rc;
    JSValue eo; // created event object
    eo = create_event(cx, obj, evname);
    set_property_bool(cx, eo, "eb$captures", false);
    set_property_bool(cx, eo, "bubbles", false);
    rc = run_function_onearg(cx, obj, "dispatchEvent", eo);
    JS_Release(eo);
    return rc;
}

bool run_event_t(const Tag *t, const char *evname)
{
    if (!allowJS || !t->jslink)
        return true;
    return run_event(t->f0->cx, *((JSValue*)t->jv), evname);
}

bool run_event_win(const Frame *f, const char *evname)
{
    if (!allowJS || !f->jslink)
        return true;
    return run_event(f->cx, *((JSValue*)f->winobj), evname);
}

bool run_event_doc(const Frame *f, const char *evname)
{
    if (!allowJS || !f->jslink)
        return true;
    return run_event(f->cx, *((JSValue*)f->docobj), evname);
}

// Allow event propagation
bool bubble_event_t(const Tag *t, const char *name)
{
    JSContext *cx;
    JSValue e; // the event object
    bool rc;
    if (!allowJS || !t || !t->jslink)
        return true;
    cx = t->f0->cx;
    e = create_event(cx, *((JSValue*)t->jv), name);
    rc = run_function_onearg(cx, *((JSValue*)t->jv), "dispatchEvent", e);
    JS_Release(e);
    return rc;
}

/*********************************************************************
This is for debugging, if a function or handler fails.
Climb up the tree to see where you are, similar to uptrace in startwindow.js.
As you climb up the tree, check for parentNode = null.
null is an object so it passes the object test.
This should never happen, but does in http://4x4dorogi.net
Also check for recursion.
If there is an error fetching nodeName or class, e.g. when the node is null,
(if we didn't check for parentNode = null in the above website),
then asking for nodeName causes yet another runtime error.
This invokes our machinery again, including uptrace if debug is on,
and it invokes the quick machinery again as well.
The resulting core dump has the stack so corrupted, that gdb is hopelessly confused.
*********************************************************************/

static void uptrace(JSContext * cx, JSValueConst node)
{
	static bool infunction = false;
	JSValue pn; // parent node
	enum ej_proptype pntype; // parent node type
	bool first = true;
	if (debugLevel < 3)
		return;
	if(infunction) {
		debugPrint(3, "uptrace recursion; this is unrecoverable!");
		exit(1);
	}
	infunction = true;
	while (true) {
		const char *nn = 0, *cn = 0; // node name class name
		JSValue nnv, cnv;
		char buf[120];
		nnv = JS_GetPropertyStr(cx, node, "nodeName");
		if(JS_IsString(nnv))
			nn = JS_ToCString(cx, nnv);
		if(nn) {
			strcpy(buf, nn);
			JS_ReleaseString(nn);
		} else strcpy(buf, "?");
		JS_Release(nnv);
		cnv = JS_GetPropertyStr(cx, node, "class");
		if(JS_IsString(cnv)) {
			cn = JS_ToCString(cx, cnv);
			int l = strlen(cn);
			int k = strlen(buf);
			if(k + 1 + l >= (int)sizeof(buf))
				l = sizeof(buf) - k - 2;
			buf[k] = '.';
			strncpy(buf + k + 1, cn, l);
			buf[k + 1 + l] = 0;
			JS_ReleaseString(cn);
		}
		debugPrint(3, "%s", buf);
		JS_Release(cnv);
		pn = JS_GetPropertyStr(cx, node, "parentNode");
		if(!first)
			JS_Release(node);
		first = false;
		pntype = top_proptype(cx, pn);
		if(pntype == EJ_PROP_NONE)
			break;
		if(pntype == EJ_PROP_NULL) {
			debugPrint(3, "null");
			JS_Release(pn);
			break;
		}
		if(pntype != EJ_PROP_OBJECT) {
			debugPrint(3, "parentNode not object, type %d", pntype);
			JS_Release(pn);
			break;
		}
// it's an object and we're ok to climb
		node = pn;
	}
	debugPrint(3, "end uptrace");
	infunction = false;
}

/*********************************************************************
Exception has been produced.
Print the error message, including line number, and send to the debug log.
I don't know how to do this, so for now, just making a standard call.
*********************************************************************/

static void processError(JSContext * cx)
{
	JSValue exc;
	const char *msg, *stack = 0;
	JSValue sv; // stack value
	int lineno = 0;
	if (debugLevel < 3)
		return;
	exc = JS_GetException(cx);
	if(!JS_IsObject(exc))
		return; // this should never happen
	msg = JS_ToCString(cx, exc); // this runs ext.toString()
	sv = JS_GetPropertyStr(cx, exc, "stack");
	if(JS_IsString(sv))
		stack = JS_ToCString(cx, sv);
	if(stack && jsSourceFile) {
// pull line number out of the stack trace; this assumes a particular format.
// First line is first stack frame, and should be @ function (file:line)
// But when we switch to ng the format is now at function(file:line:offset)
		const char *p = strchr(stack, '\n');
		if(p) {
			if(p > stack && p[-1] == ')') --p;
			while(p > stack && isdigitByte(p[-1])) --p;
			if(p > stack && p[-1] == ':') --p;
			while(p > stack && isdigitByte(p[-1])) --p;
			if(p > stack && p[-1] == ':') --p;

			if(*p == ':' && isdigitByte(p[1]))
				lineno = atoi(p+1);
			if(lineno < 0) lineno = 0;
		}
	}
	if(!jsSourceFile) // no file, just the message
		debugPrint(3, "%s", msg);
	else if(lineno)
// in the duktape version, the line number was off by 1, so I adjusted it;
// in quick, the line number is accurate, so I have to unadjust it.
		debugPrint(3, "%s line %d: %s", jsSourceFile, lineno + jsLineno - 1, msg);
	else if(jsLineno > 1)
		debugPrint(3, "%s near line %d: %s", jsSourceFile, lineno + jsLineno - 1, msg);
	else
		debugPrint(3, "%s: %s", jsSourceFile, msg);
	if(stack) {
		debugPrint(3, "%s", stack);
		JS_ReleaseString(stack);
	}
	JS_ReleaseString(msg);
	JS_Release(sv);
	JS_Release(exc);
}

// This function takes over the JSValue, the caller should not free it.
// disconnect TagObject will free it.
static void connectTagObject(Tag *t, JSValue p)
{
	JSContext *cx = t->f0->cx;
	if(t->jslink) return;
	t->jv = allocMem(sizeof(p));
	*((JSValue*)t->jv) = p;
	t->jslink = true;
	debugPrint(6, "connect %d %s", t->seqno, t->info->name);
// Below a frame, t could be a manufactured document for the new window.
// We don't want to set eb$seqno in this case.
	if(t->action != TAG_DOC) {
		JS_DefinePropertyValueStr(cx, p, "eb$seqno", JS_NewInt32(cx, t->seqno), 0);
	}
}

void disconnectTagObject(Tag *t)
{
	if (!t->jslink)
		return;
// This is where the null context bug can occur, as described at the top
// of this file. Since we are using jsrt directly it is no longer an issue.
	JS_Release(*((JSValue*)t->jv));
	free(t->jv);
	t->jv = 0;
	t->jslink = false;
	debugPrint(6, "disconnect %d %s", t->seqno, t->info->name);
}

// this is for frame expansion
void reconnectTagObject(Tag *t)
{
	JSValue cdo; // contentDocument object
	cdo = JS_DupValue(cf->cx, *((JSValue*)cf->docobj));
// this duplication represents a regrab on the document object.
// It will be freed when the frame is freed, and when the document tag is disconnected.
	disconnectTagObject(t);
	connectTagObject(t, cdo);
}

/*********************************************************************
connectTagObject() stamps the sequence number onto every tag object,
so we can index the tag array directly instead of scanning it.
Read it as an own data property, and never through the ordinary property
machinery: a getter on a forged receiver must not run while we are in the
middle of a native dom call.
The number is only a hint, it comes from the js world after all.
The pointer comparison below is what actually establishes the tag,
and if anything doesn't line up we return 0 and the caller scans.
*********************************************************************/

static Tag *tagFromSeqno(JSContext *cx, JSValueConst v)
{
	JSPropertyDescriptor d;
	JSAtom a = JS_NewAtom(cx, "eb$seqno");
	Tag *t = 0;
	int seqno;
	if(JS_GetOwnProperty(cx, &d, v, a) > 0) {
		if(!(d.flags & JS_PROP_GETSET) && JS_IsNumber(d.value) &&
		!JS_ToInt32(cx, &seqno, d.value) &&
		seqno >= 0 && seqno < cw->numTags)
			t = tagList[seqno];
		JS_Release(d.value);
		JS_Release(d.getter);
		JS_Release(d.setter);
	}
	JS_FreeAtom(cx, a);
	if(t && !(t->jslink && !t->dead &&
	JS_VALUE_GET_PTR(*((JSValue*)t->jv)) == JS_VALUE_GET_PTR(v)))
		t = 0;
	return t;
}

static Tag *tagFromObject(JSContext *cx, JSValueConst v)
{
	int i;
	Tag *t;
	if (!tagList)
		i_printfExit(MSG_NullListInform);
	if(!JS_IsObject(v)) {
		debugPrint(3, "tagFromObject(nothing)");
		return 0;
	}
	if((t = tagFromSeqno(cx, v)))
		return t;
	for (i = 0; i < cw->numTags; ++i) {
		t = tagList[i];
		if (t->jslink && JS_VALUE_GET_PTR(*((JSValue*)t->jv)) == JS_VALUE_GET_PTR(v) && !t->dead)
			return t;
	}
	debugPrint(3, "tagFromObject() returns null");
	return 0;
}

// Create a new tag for this pointer, only used by document.createElement().
static Tag *tagFromObject2(JSValueConst v, const char *tagname)
{
	Tag *t;
// If the tag is not created, we should release(v),
// since that value will never be taken over by a tag.
	if (!tagname) {
fail:
		JS_Release(v);
		return 0;
	}
	t = newTag(cf, tagname);
	if (!t) {
		debugPrint(3, "cannot create tag node %s", tagname);
		goto fail;
	}
	connectTagObject(t, v);
/* this node now has a js object, don't decorate it again. */
	t->step = 2;
/* and don't render it unless it is linked into the active tree */
	t->deleted = true;
	return t;
}

// some do-nothing native methods
static JSValue nat_void(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
        (void) cx;
        (void) this;
        (void) argc;
        (void) argv;
	return JS_UNDEFINED;
}

static JSValue nat_null(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
        (void) cx;
        (void) this;
        (void) argc;
        (void) argv;
	return JS_NULL;
}

static JSValue nat_true(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
        (void) cx;
        (void) this;
        (void) argc;
        (void) argv;
	return JS_TRUE;
}

static JSValue nat_false(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
        (void) cx;
        (void) this;
        (void) argc;
        (void) argv;
	return JS_FALSE;
}

static JSValue nat_dbf(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	int32_t n = 0;
	int rc = 0;
	if(argc >= 1)
		JS_ToInt32(cx, &n, argv[0]);
	switch(n) {
		case 1: rc = debugEvent; break;
		case 2: rc = debugClone; break;
		case 3: rc = debugThrow; break;
		case 4: return JS_NewInt32(cx, ++cw->ehsn);
		case 5: rc = debugCol; break;
		case 6: rc = debugMut; break;
	}
        (void) this;
	return JS_NewBool(cx, rc);
}

static JSValue nat_array(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
        (void) this;
        (void) argc;
        (void) argv;
	return JS_NewArray(cx);
}

static JSValue nat_makeBoundary(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    JSValue v = JS_NewString(cx, makeBoundary());
    (void) this;
    (void) argc;
    (void) argv;
    return v;
}

// object keys, just for debugging from jdb
static JSValue nat_ok(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    JSValue keys = JS_NewArray(cx);
    if(argc >= 1 && JS_IsObject(argv[0])) {
        JSPropertyEnum *p_list;
        uint32_t p_len, i;
        JS_GetOwnPropertyNames(cx, &p_list, &p_len, argv[0], JS_GPN_STRING_MASK);
        for(i=0; i<p_len; ++i) {
            JSAtom a = JS_NewAtomUInt32(cx, i);
// Using AtomToValue, I think that allocates a value.
// I don't think I should be using DupValue here, but I'm not sure.
            JS_SetProperty(cx, keys, a, JS_AtomToValue(cx, p_list[i].atom));
            JS_FreeAtom(cx, a);
        }
        JS_FreePropertyEnum(cx, p_list, p_len);
    }
    (void) this;
    return keys;
}

static JSValue nat_allow_css(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    JSValue keys = JS_NewArray(cx);
    int i;
    const char *p;
    for(i=0; (p = allowableStyleElements[i]); ++i) {
        JSAtom a = JS_NewAtomUInt32(cx, i);
        JS_SetProperty(cx, keys, a, JS_NewString(cx, p));
        JS_FreeAtom(cx, a);
    }
    (void) this;
    (void) argc;
    (void) argv;
    return keys;
}

static JSValue nat_new_location(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	const char *s = emptyString;
	if(argc >= 1)
		s = JS_ToCString(cx, argv[0]);
	if (s && *s) {
		char *t = cloneString(s);
/* url on one line, name of window on next line */
		char *u = strchr(t, '\n');
		*u++ = 0;
		debugPrint(4, "window %s|%s", t, u);
		domOpensWindow(t, u);
		nzFree(t);
	}
	if(argc >= 1)
		JS_ReleaseString(s);
        (void) this;
	return JS_UNDEFINED;
}

static JSValue nat_mywin(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
/*********************************************************************
Do not use JS_GetGlobalObject(cx) for this, in fact don't use it for anything.
It doesn't do what you think.
In duktape it does what you want; returns window for the named context.
In quickjs, it returns the window of where it was compiled.
That's no help; I could have just said window.
I specifically set up cf->winobj for the window object, so use that.
It is possible for cf->winobj to be null - though I ran for years
without running into this corner case. Browse a page with no js.
Then turn on js and expand a frame.
The entire page is rendered in context 1, but there is no js there.
Within the frame, js is active,
but outside of that frame, the window object could be null.
*********************************************************************/
	if(!cf->winobj) return JS_NULL;
        (void) this;
        (void) argc;
        (void) argv;
	return JS_DupValue(cx, *(JSValue*)cf->winobj);
}

static JSValue nat_mydoc(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	if(!cf->docobj) return JS_NULL;
        (void) this;
        (void) argc;
        (void) argv;
	return JS_DupValue(cx, *(JSValue*)cf->docobj);
}

static JSValue nat_hasFocus(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
        (void) this;
        (void) argc;
        (void) argv;
	return JS_NewBool(cx, foregroundWindow);
}

static JSValue nat_puts(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    if(argc >= 1) {
        const char *str = JS_ToCString(cx, argv[0]);
        if (str) {
// make sure some bad person doesn't send bizarre control characters
// or escape sequences to your terminal.
            const char *s = str;
            uchar c;
            while((c = *(const uchar*)s)) {
                if((c >= 1 && c <= 6) || (c >= 14 && c <= 31))
                    printf("x%02x", c);
                else printf("%c", c);
                ++s;
            }
            JS_ReleaseString(str);
        }
    }
    printf("\n");
    (void) this;
    return JS_UNDEFINED;
}

// write local file
static JSValue nat_wlf(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	const char *s = JS_ToCString(cx, argv[0]);
	int len = strlen(s);
	const char *filename = JS_ToCString(cx, argv[1]);
	int fh;
	bool safe = false;
	if (stringEqual(filename, "from") || stringEqual(filename, "jslocal"))
		safe = true;
	if (filename[0] == 'f') {
		int i;
		for (i = 1; isdigitByte(filename[i]); ++i) ;
		if (i > 1 && (stringEqual(filename + i, ".js") ||
			      stringEqual(filename + i, ".css")))
			safe = true;
	}
	if (!safe)
		goto done;
	fh = open(filename, O_CREAT | O_TRUNC | O_WRONLY | O_TEXT | O_CLOEXEC, MODE_rw);
	if (fh < 0) {
		printf("cannot create file %s\n", filename);
		goto done;
	}
	if (write(fh, s, len) < len)
		printf("cannot write file %s\n", filename);
	close(fh);
	if (stringEqual(filename, "jslocal"))
		writeShortCache();

done:
	JS_ReleaseString(s);
	JS_ReleaseString(filename);
        (void) this;
        (void) argc;
	return JS_UNDEFINED;
}

static JSValue nat_media(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	const char *s = JS_ToCString(cx, argv[0]);
	bool rc = false;
	if (s && *s) {
		char *t = cloneString(s);
		rc = matchMedia(t);
		nzFree(t);
	}
	JS_ReleaseString(s);
        (void) this;
        (void) argc;
	return JS_NewBool(cx, rc);
}

static JSValue nat_logputs(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    jsInterruptCheck(cx);
    const char *s = JS_ToCString(cx, argv[1]);
    int32_t minlev = 99;
    JS_ToInt32(cx, &minlev, argv[0]);
    if (debugLevel >= minlev && s && *s)
        debugPrint(3, "%s", s);
    JS_ReleaseString(s);
    (void) this;
    (void) argc;
    return JS_UNDEFINED;
}

// Fill a typed array with random bytes, for crypto.getRandomValues().
// These come from openssl, and are fit for keys and tokens;
// Math.random() is not. Return false if we could not get them.
static JSValue nat_random(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    size_t offset = 0, length = 0, per = 0, size = 0;
    uint8_t *buf;
    JSValue ab;
    bool ok = false;
    (void) this;
    if (argc < 1) return JS_FALSE;
    ab = JS_GetTypedArrayBuffer(cx, argv[0], &offset, &length, &per);
    if (JS_IsException(ab)) {
        JS_Release(JS_GetException(cx));
        return JS_FALSE;
    }
    buf = JS_GetArrayBuffer(cx, &size, ab);
    if (buf && offset <= size && length <= size - offset)
        ok = (length == 0 || RAND_bytes(buf + offset, (int)length) == 1);
    JS_Release(ab);
    return JS_NewBool(cx, ok);
}

/*********************************************************************
Compress or expand bytes, for CompressionStream and DecompressionStream.
eb$zip(format, bytes, expand), where format is gzip, deflate or deflate-raw,
and bytes is a Uint8Array. Returns an ArrayBuffer, or null if the format
is unknown or the data is bad, truncated, or followed by junk.
It is all done in one call; the data is already in memory.
*********************************************************************/

// don't let a small file expand to fill the machine
#define ZIP_LIMIT 0x20000000

static JSValue nat_zip(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    size_t offset = 0, length = 0, per = 0, size = 0;
    size_t outlen = 0, outsize;
    uint8_t *in, *out;
    const char *format;
    int bits, rc;
    bool expand, ok = false;
    z_stream z;
    JSValue ab, v;
    (void) this;
    if (argc < 3) return JS_NULL;
    format = JS_ToCString(cx, argv[0]);
    if (!format) {
        JS_Release(JS_GetException(cx));
        return JS_NULL;
    }
    if (stringEqual(format, "gzip")) bits = 15 + 16;
    else if (stringEqual(format, "deflate")) bits = 15;
    else if (stringEqual(format, "deflate-raw")) bits = -15;
    else bits = 0;
    JS_FreeCString(cx, format);
    if (!bits) return JS_NULL;
    expand = JS_ToBool(cx, argv[2]);
    ab = JS_GetTypedArrayBuffer(cx, argv[1], &offset, &length, &per);
    if (JS_IsException(ab)) {
        JS_Release(JS_GetException(cx));
        return JS_NULL;
    }
    in = JS_GetArrayBuffer(cx, &size, ab);
    if (!in || offset > size || length > size - offset || length > ZIP_LIMIT) {
        JS_Release(ab);
        return JS_NULL;
    }
    memset(&z, 0, sizeof(z));
    rc = expand ? inflateInit2(&z, bits) :
    deflateInit2(&z, Z_DEFAULT_COMPRESSION, Z_DEFLATED, bits, 8, Z_DEFAULT_STRATEGY);
    if (rc != Z_OK) {
        JS_Release(ab);
        return JS_NULL;
    }
    outsize = expand ? length * 4 + 1024 : deflateBound(&z, length) + 64;
    out = allocMem(outsize);
    z.next_in = in + offset;
    z.avail_in = length;
    while (true) {
        if (outlen == outsize) {
            if (outsize >= ZIP_LIMIT) break;
            outsize *= 2;
            out = reallocMem(out, outsize);
        }
        z.next_out = out + outlen;
        z.avail_out = outsize - outlen;
        rc = expand ? inflate(&z, Z_NO_FLUSH) : deflate(&z, Z_FINISH);
        outlen = outsize - z.avail_out;
        if (rc == Z_STREAM_END) {
// anything after the end of the compressed data is an error
            ok = (z.avail_in == 0);
            break;
        }
// out of room is fine, we make more; anything else is bad data
        if (rc != Z_OK && rc != Z_BUF_ERROR) break;
// room to write and nothing more to read: the input stopped early
        if (z.avail_out && !z.avail_in) break;
    }
    if (expand) inflateEnd(&z); else deflateEnd(&z);
    JS_Release(ab);
    v = ok ? JS_NewArrayBufferCopy(cx, out, outlen) : JS_NULL;
    nzFree(out);
    return v;
}

/*********************************************************************
Time zones, for Intl.DateTimeFormat.
The name of our own zone, like America/Denver, comes from $TZ if that is
set, or from the link /etc/localtime, or from /etc/timezone.
*********************************************************************/

static bool zoneNameOK(const char *z)
{
    const char *t;
    if (!isalphaByte(*z) || strlen(z) > 60 || strstr(z, "..")) return false;
    for (t = z; *t; ++t)
        if (!isalnumByte(*t) && !strchr("/_+-", *t)) return false;
    return true;
}

static const char *localZoneName(void)
{
    static char zone[64];
    static bool done;
    const char *s;
    char buf[400];
    int n;
    FILE *f;
    if (done) return zone;
    done = true;
    s = getenv("TZ");
    if (s && *s == ':') ++s;
    if (s && *s) {
// $TZ rules, whether it names a zone or not; /etc/localtime is not in play.
// If it is something like UTC0, we have no name, and javascript says UTC.
        snprintf(buf, sizeof(buf), "/usr/share/zoneinfo/%s", s);
        if (zoneNameOK(s) && !access(buf, R_OK))
            strcpy(zone, s);
        return zone;
    }
    n = readlink("/etc/localtime", buf, sizeof(buf) - 1);
    if (n > 0) {
        buf[n] = 0;
        s = strstr(buf, "zoneinfo/");
        if (s && zoneNameOK(s + 9)) {
            strcpy(zone, s + 9);
            return zone;
        }
    }
    f = fopen("/etc/timezone", "r");
    if (f) {
        if (fgets(buf, 64, f)) {
            buf[strcspn(buf, "\r\n")] = 0;
            if (zoneNameOK(buf)) strcpy(zone, buf);
        }
        fclose(f);
    }
    return zone;
}

static JSValue nat_timezone(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    (void) this;
    (void) argc;
    (void) argv;
    return JS_NewString(cx, localZoneName());
}

// The system's table of time zones, as text, one zone per line,
// with the name in the third tab separated field. Null if there is none.
static JSValue nat_zonelist(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    FILE *f = fopen("/usr/share/zoneinfo/zone.tab", "r");
    char *buf;
    size_t n;
    JSValue v;
    (void) this;
    (void) argc;
    (void) argv;
    if(!f) return JS_NULL;
// this file is about 20K; refuse anything silly
    buf = allocMem(200000);
    n = fread(buf, 1, 200000, f);
    fclose(f);
    v = JS_NewStringLen(cx, buf, n);
    nzFree(buf);
    return v;
}

/*********************************************************************
Minutes east of Greenwich for a named zone at a given time, in ms,
or null if the system does not know that zone.
The C library can only tell us about the zone in $TZ, so we change $TZ
and change it back. Javascript runs in the foreground thread;
a background thread that asked for the local time in this instant
could see the other zone.
*********************************************************************/
static JSValue nat_tzoffset(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    const char *z;
    char *old;
    char path[120];
    double ms = 0;
    time_t t;
    struct tm tm;
    long off;
    (void) this;
    if (argc < 2) return JS_NULL;
    z = JS_ToCString(cx, argv[0]);
    if (!z) return JS_NULL;
    JS_ToFloat64(cx, &ms, argv[1]);
    snprintf(path, sizeof(path), "/usr/share/zoneinfo/%s", z);
    if (!zoneNameOK(z) || access(path, R_OK)) {
        JS_ReleaseString(z);
        return JS_NULL;
    }
    old = getenv("TZ");
    if (old) old = cloneString(old);
    setenv("TZ", z, 1);
    tzset();
    t = (time_t) floor(ms / 1000);
    localtime_r(&t, &tm);
    off = tm.tm_gmtoff;
    if (old) setenv("TZ", old, 1); else unsetenv("TZ");
    tzset();
    nzFree(old);
    JS_ReleaseString(z);
    return JS_NewInt32(cx, (int)(off / 60));
}

static JSValue nat_prompt(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	const char *msg = 0;
	const char *answer = 0;
	const char *retval = emptyString;
	char inbuf[80];
	JSValue v;
	if (argc > 0)
		msg = JS_ToCString(cx, argv[0]);
	if (argc > 1)
		answer = JS_ToCString(cx, argv[1]);
	if (msg && *msg) {
		char c, *s;
		printf("%s", msg);
/* If it doesn't end in space or question mark, print a colon */
		c = msg[strlen(msg) - 1];
		if (!isspaceByte(c)) {
			if (!ispunctByte(c))
				printf(":");
			printf(" ");
		}
		if (answer && *answer)
			printf("[%s] ", answer);
		fflush(stdout);
		if (!fgets(inbuf, sizeof(inbuf), stdin))
			exit(5);
// chomp
		s = inbuf + strlen(inbuf);
		if (s > inbuf && s[-1] == '\n')
			*--s = 0;
		retval = inbuf[0] ? inbuf : answer;
// no answer and no input could leave retval null
		if(!retval)
			retval = emptyString;
	}
	v = JS_NewString(cx, retval);
	if(argc > 0)
		JS_ReleaseString(msg);
	if(argc > 1)
		JS_ReleaseString(answer);
        (void) this;
	return v;
}

static JSValue nat_confirm(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	const char *msg = 0;
	bool answer = false, first = true;
	char c = 'n';
	char inbuf[80];
        (void) this;
	if(argc > 0)
		msg = JS_ToCString(cx, argv[0]);
	if (msg && *msg) {
		while (true) {
			printf("%s", msg);
			c = msg[strlen(msg) - 1];
			if (!isspaceByte(c)) {
				if (!ispunctByte(c))
					printf(":");
				printf(" ");
			}
			if (!first)
				printf("[y|n] ");
			first = false;
			fflush(stdout);
			if (!fgets(inbuf, sizeof(inbuf), stdin))
				exit(5);
			c = *inbuf;
			if (c && strchr("nNyY", c))
				break;
		}
	}
	if (c == 'y' || c == 'Y')
		answer = true;
	if(argc > 0)
		JS_ReleaseString(msg);
	return JS_NewBool(cx, answer);
}

static JSValue nat_rgb(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	const char *word = 0;
	const char *answer = 0;
	JSValue v;
	if (argc > 0)
		word = JS_ToCString(cx, argv[0]);
	answer = color2rgb(word);
	v = JS_NewString(cx, answer);
	if(word)
		JS_ReleaseString(word);
        (void) this;
	return v;
}

// Sometimes control c can interrupt long running javascript, if the script
// calls our native methods.
static bool jsCheckAndThrow(JSContext * cx)
{
	if (!intFlag)
		return false;
// throw an exception here, and return true.
// That should stop things, unless we're in a try catch block.
	JSValue e = JS_NewError(cx);
	JS_SetPropertyStr(cx, e, "name", JS_NewString(cx, "user interrupt"));
// By throwing e, javascript takes it over,
// it is linked to context, we don't have to free it.
	JS_Throw(cx, e);
	return true;
}

char frameContent[60];

void forceFrameExpand(Tag *t)
{
	if(t->expf)
		return; // already expanded
	Frame *save_cf = cf;
	const char *save_src = jsSourceFile;
	int save_lineno = jsLineno;
	bool save_plug = pluginsOn;
	JSValue cd2, cw2;
	pluginsOn = false;
	frameContent[0] = 0;
	frameExpandLine(0, t);
	if(!t->f1) { // didn't work
// create some dummy objects for window and document.
		JSContext *cx = t->f0->cx;
		cd2 = instantiate(cx, *((JSValue*)t->jv), "content$document", 0);
		cw2 = instantiate(cx, *((JSValue*)t->jv), "content$window", 0);
		set_property_string(cx, cd2, "contentType", frameContent);
// acid3 test 14 and 15 need getElementsByTagName to exist.
		JS_SetPropertyStr(cx, cd2, "getElementsByTagName",
		JS_NewCFunction(cx, nat_array, "tagname_stub", 0));
		JS_Release(cd2);
		JS_Release(cw2);
// technically this is loaded, even though could be error 404,
// or incorect content type, etc.
// The onload function didn't run after browse; run it now.
		if (isURL(t->href) && !isDataURI(t->href))
			run_event_t(t, "onload");
	}
	cf = save_cf;
	jsSourceFile = save_src;
	jsLineno = save_lineno;
	pluginsOn = save_plug;
}

// contentDocument getter setter; this is a bit complicated.
static JSValue getter_cd(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	jsInterruptCheck(cx);
	Tag *t;
	JSValue ao; // alternate object
	t = tagFromObject(cx, this);
	if(!t)
		goto fail;
	if(!t->f1)
		forceFrameExpand(t);
	if(!t->f1 || !t->f1->jslink) // should not happen
		goto fail;
// we have to pass a copy of the document object, so we can retain the original
	return JS_DupValue(cx, *((JSValue*)t->f1->docobj));
fail:
	ao = get_property_object(cx, *((JSValue*)t->jv), "content$document");
	if(JS_IsObject(ao))
		return ao;
        (void) argc;
        (void) argv;
	return JS_NULL;
}

static JSValue getter_cw(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	jsInterruptCheck(cx);
	Tag *t;
	JSValue ao; // alternate object
	t = tagFromObject(cx, this);
	if(!t)
		goto fail;
	if(!t->f1)
		forceFrameExpand(t);
	if(!t->f1 || !t->f1->jslink) // should not happen
		goto fail;
// we have to pass a copy of the window object, so we can retain the original
	return JS_DupValue(cx, *((JSValue*)t->f1->winobj));
fail:
	ao = get_property_object(cx, *((JSValue*)t->jv), "content$document");
	if(JS_IsObject(ao))
		return ao;
        (void) argc;
        (void) argv;
	return JS_NULL;
}

static bool remember_contracted;

static JSValue nat_unframe(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	if(argc >= 1 && JS_IsObject(argv[0])) {
		int i, n;
		Tag *t, *cdt;
		Frame *f, *f1;
		t = tagFromObject(cx, argv[0]);
		if (!t) {
			debugPrint(3, "unframe couldn't find tag");
			goto done;
		}
		                if (!(cdt = t->firstchild) || cdt->action != TAG_DOC) {
			                        debugPrint(1, "unframe child tag isn't right");
			goto done;
		}
		underKill(cdt);
		disconnectTagObject(cdt);
		f1 = t->f1;
		t->f1 = 0;
		remember_contracted = t->contracted;
		if (f1 == cf) {
			debugPrint(1, "deleting the current frame, this shouldn't happen");
			goto done;
		}
		for (f = &(cw->f0); f; f = f->next)
			if (f->next == f1)
				break;
		if (!f) {
			debugPrint(1, "unframe can't find prior frame to relink");
			goto done;
		}
		f->next = f1->next;
		freeFrame(f1);
	// cdt use to belong to f1, which no longer exists.
		cdt->f0 = f; // back to its parent frame
	// A running frame could create nodes in its parent frame, or any other frame.
		n = 0;
		for (i = 0; i < cw->numTags; ++i) {
			t = tagList[i];
			if (t->f0 == f1)
				t->f0 = f, ++n;
		}
		if (n)
			debugPrint(3, "%d nodes pushed up to the parent frame", n);
	}
done:
        (void) cx;
        (void) this;
	return JS_UNDEFINED;
}

static JSValue nat_unframe2(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
        (void) cx;
        (void) this;
	if(argc >= 1 && JS_IsObject(argv[0])) {
		Tag *t = tagFromObject(cx, argv[0]);
		if(t)
			t->contracted = remember_contracted;
	}
	return JS_UNDEFINED;
}

// We need to call and remember up to 3 node names, to carry dom changes
// across to html. As in parent.insertBefore(newChild, existingChild);
// These names are used by domSetsLinkage().
static const char *embedNodeName(JSContext * cx, JSValueConst obj)
{
	static char buf[3][MAXTAGNAME];
	char *b;
	static int cycle = 0;
	const char *nodeName;
	JSValue v;
        b = buf[cycle];
	*b = 0;

	v = 	JS_GetPropertyStr(cx, obj, "nodeName");
	nodeName = JS_ToCString(cx, v);
	if(nodeName) {
                copyString(b, nodeName, MAXTAGNAME);
		JS_ReleaseString(nodeName);
	}
	JS_Release(v);
	caseShift(b, 'l');
        cycle = (cycle + 1) % 3;
	return b;
}

static void domSetsLinkage(char type, JSValueConst p_j, const char *p_name,
JSValueConst a_j, JSValueConst b_j)
{
    const char *a_name, *b_name; // node name of parent, a, and b
    Tag *parent, *add, *before, *c, *t;
    int action;
    char *jst; // generic javascript string
    JSContext *cx = cf->cx;

// Some functions in demin.js create, link, and then remove nodes, before
// there is a document. Don't run any side effects in this case.
    if (!cw->tags) return;

    if(!p_name && JS_IsObject(p_j)) p_name = embedNodeName(cx, p_j);
    if(!p_name || !p_name[0]) { // should never happen
        debugPrint(3, "domSetsLinkage, this.nodeName is null");
        return;
}
    a_name = b_name = emptyString;
    if(JS_IsObject(a_j)) a_name = embedNodeName(cx, a_j);
    if(JS_IsObject(b_j)) b_name = embedNodeName(cx, b_j);

	if (type == 'c') {	// create
		parent = tagFromObject2(JS_DupValue(cx, p_j), p_name);
		if (parent) {
			debugPrint(4, "linkage, %s %d created",
				   p_name, parent->seqno);
// creating the new tag, with t->jv, represents a regrab
			if (parent->action == TAG_SCRIPT)
				parent->scriptgen = 1;
		}
		return;
	}

	parent = tagFromObject(cx, p_j);
// If parent node has been removed, we don't have to keep its linkage current.
	if (!parent)
		return;
	if(!(add = tagFromObject(cx, a_j))) {
		add = tagFromObject2(JS_DupValue(cx, a_j), a_name);
	}
	if(!add)
		return;

	if (type == 'r') {
/* add is a misnomer here, it's being removed */
		add->deleted = true;
		debugPrint(4, "linkage, %s %d removed from %s %d",
			   a_name, add->seqno, p_name, parent->seqno);
		add->parent = NULL;
		if (parent->firstchild == add)
			parent->firstchild = add->sibling;
		else {
			c = parent->firstchild;
			if (c) {
				for (; c->sibling; c = c->sibling) {
					if (c->sibling != add)
						continue;
					c->sibling = add->sibling;
					break;
				}
			}
		}
		add->sibling = NULL;
		return;
	}

/* check and see if this link would turn the tree into a circle, whence
 * any subsequent traversal would fall into an infinite loop.
 * Child node must not have a parent, and, must not link into itself.
 * Oddly enough the latter seems to happen on acid3.acidtests.org,
 * linking body into body, and body at the top has no parent,
 * so passes the "no parent" test, whereupon I had to add the second test. */
	if (add->parent || add == parent) {
		if (debugLevel >= 3) {
			debugPrint(3,
				   "linkage cycle, cannot link %s %d into %s %d",
				   a_name, add->seqno, p_name, parent->seqno);
			if (type == 'b') {
				before = tagFromObject(cx, b_j);
				debugPrint(3, "before %s %d", b_name,
					   (before ? before->seqno : -1));
			}
			if (add->parent)
				debugPrint(3,
					   "the child already has parent %s %d",
					   add->parent->info->name,
					   add->parent->seqno);
			debugPrint(3,
				   "Aborting the link, some data may not be rendered.");
		}
		return;
	}

	if (type == 'b') {	/* insertBefore */
		before = tagFromObject(cx, b_j);
// creating a new tag won't help here; this object has to be
// in the tree, or how can we insert before?
		if(!before)
			return;
		debugPrint(4, "linkage, %s %d linked into %s %d before %s %d",
			   a_name, add->seqno, p_name, parent->seqno,
			   b_name, before->seqno);
		c = parent->firstchild;
		if (!c)
			return;
		if (c == before) {
			parent->firstchild = add;
			add->sibling = before;
			goto ab;
		}
		while (c->sibling && c->sibling != before)
			c = c->sibling;
		if (!c->sibling)
			return;
		c->sibling = add;
		add->sibling = before;
		goto ab;
	}

/* type = a, appendchild */
	debugPrint(4, "linkage, %s %d linked into %s %d",
		   a_name, add->seqno, p_name, parent->seqno);
	if (!parent->firstchild)
		parent->firstchild = add;
	else {
		c = parent->firstchild;
		while (c->sibling)
			c = c->sibling;
		c->sibling = add;
	}

ab:
	add->parent = parent;
	add->deleted = false;

	t = add;
	debugPrint(4, "adjust %s %d", a_name, t->seqno);
	action = t->action;
	cx = t->f0->cx;

	switch (action) {
	case TAG_INPUT:
		jst = get_property_string_t(t, "type");
		setTagAttr(t, "type", jst);
		nzFree(t->value);
		t->value = get_property_string_t(t, "value");
		htmlInputHelper(t);
		break;

	case TAG_OPTION:
		if (!t->value)
			t->value = emptyString;
		if (!t->textval)
			t->textval = emptyString;
		break;

	case TAG_TA:
		t->action = TAG_INPUT;
		t->itype = INP_TA;
		nzFree(t->value);
		t->value = get_property_string_t(t, "value");
		if (!t->value)
			t->value = emptyString;
// Need to create the side buffer here.
		formControl(t, true);
		break;

	case TAG_SELECT:
		t->action = TAG_INPUT;
		t->itype = INP_SELECT;
		if (typeof_property(cx, *((JSValue*)t->jv), "multiple"))
			t->multiple = true;
		formControl(t, true);
		break;

	case TAG_TR:
		t->controller = findOpenTag(t, TAG_TABLE);
		break;

	case TAG_TD:
		t->controller = findOpenTag(t, TAG_TR);
		break;

	case TAG_TEXT:
// if the text is in the child, push it up to the text attribute
		if(parent->action == TAG_SCRIPT) {
			char *u = get_property_string(cx, *((JSValue*)t->jv), "data");
			if(u && *u)
			set_property_string(cx, *((JSValue*)parent->jv), "text", u);
			nzFree(u);
		}
		break;

	}			// switch
}

static JSValue nat_linkage(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    jsInterruptCheck(cx);
    const char *typestring = JS_ToCString(cx, argv[0]);
    char type = typestring[0];
    JS_ReleaseString(typestring);
    const char *tagname = 0;
    if(type == 'c')
        tagname = JS_ToCString(cx, argv[2]);
    domSetsLinkage(type, argv[1], tagname, argv[3], argv[4]);
    if(tagname)
        JS_ReleaseString(tagname);
(void)this;
    (void)argc;
    return JS_UNDEFINED;
}

/*********************************************************************
This function is similar to an observer watching for changes in character data.
In fact there is already a setter on TextNode.data for that very purpose.
If there are observers watching, it generates mutation records.
Since we have a setter anyways, report any changes back to C
via this native method. Thus the text fields are always up to date.
I don't have to check with javascript every time I render every little
piece of text. That should make the process more efficient.
Note that this function uses the tag sequence number to identify the tag,
not the tag object. That is also more efficient.
I don't have to vector through tagFromObject().
Why don't I do this more often?
Example, why didn't I do it above, in nat_linkage?
For one thing, when the type is c, we are creating the tag.
It doesn't exist yet. I can't use its sequence number.
I could use sequence numbers for a (append), or b (insert before),
and that would be a tad faster; but confusing to sometimes use objects
and sometimes sequence numbers.
However, in other functions I can perhaps use sequence numbers,
and I may start doing that in the future.
*********************************************************************/

static JSValue nat_characterData(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    jsInterruptCheck(cx);
    int seqno;
    JS_ToInt32(cx, &seqno, argv[0]);
    if(seqno < 0 || seqno >= cw->numTags) return JS_UNDEFINED;
    Tag *t = tagList[seqno];
    if(t->action != TAG_TEXT) return JS_UNDEFINED;
    const char *datastring = JS_ToCString(cx, argv[1]);
    if(!stringEqual(t->textval, datastring)) {
        nzFree0(t->textval);
// js heap might not be the same as our heap
        if(datastring[0])
            t->textval = cloneString(datastring);
    }
    JS_ReleaseString(datastring);
(void)this;
    (void)argc;
    return JS_UNDEFINED;
}

static JSValue set_timeout(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv, bool isInterval)
{
	JSValue to; // timer object
	JSValue fo; // function object
// fo is handled differently, I don't grab and release as there will
// be just one at the end, and it will become a timer property.
	JSValue g = *(JSValue*)cf->winobj;
	bool cc_error = false;
	int32_t n = 0;
	JSValue r = JS_UNDEFINED;
	const char *body; // function body
	char fname[48]; // function name
	const char *fstr; // function string
	static char fpn[24]; // fake property name
	const char *s;

	if (argc == 0)
		return JS_UNDEFINED;

	debugPrint(5, "timer in");
// if second parameter is missing, leave milliseconds at its default.
    if (argc > 1 && JS_IsNumber(argv[1]))
        JS_ToInt32(cx, &n, argv[1]);
    if(n < 0) n = 0;
// don't let an interval chew up the cpu
    if(isInterval && n < 200) n = 200;

	if(JS_IsFunction(cx, argv[0])) {
		fo = JS_DupValue(cx, argv[0]);
		JSAtom a = JS_NewAtom(cx, "toString");
		JSValue list[1];
		r = JS_Invoke(cx, argv[0], a, 0, list);
		JS_FreeAtom(cx, a);
		body = 0;
		if(JS_IsString(r))
			body = JS_ToCString(cx, r);
	} else if (JS_IsString(argv[0])) {
// compile the string to get a funct.
// I do this in C in the other engines, but can't figure it out in quick, so,
// instead I use the js function that I already wrote.
		JSValue l[2];
		JSAtom a = JS_NewAtom(cx, "handlerCompile");
		body = JS_ToCString(cx, argv[0]);
		l[0] = argv[0];
		l[1] = JS_NULL;
		fo = JS_Invoke(cx, g, a, 2, l);
		JS_FreeAtom(cx, a);
		if (JS_IsException(fo)) {
			processError(cx);
			cc_error = true;
			JS_Release(fo);
			fo = JS_NewCFunction(cx, nat_void, "void", 0);
		}
		if (!JS_IsFunction(cx, fo)) {
			debugPrint(3, "compiled string '%s' does not produce a function", body);
			cc_error = true;
			JS_Release(fo);
			fo = JS_NewCFunction(cx, nat_void, "void", 0);
		}
// Now looks like a function object, just like the previous case.
	} else {
// oops, not a function or a string.
		return JS_UNDEFINED;
	}

// pull the function name out of the body, if that makes sense.
	strcpy(fname, "?");
	if((fstr = body)) {
		s = fstr;
		skipWhite(&s);
		if (memEqualCI(s, "javascript:", 11))
			s += 11;
		skipWhite(&s);
		if (isalphaByte(*s) || *s == '_') {
			char *j;
			for (j = fname; isalnumByte(*s) || *s == '_'; ++s) {
				if (j < fname + sizeof(fname) - 3)
					*j++ = *s;
			}
			strcpy(j, "()");
			skipWhite(&s);
			if (*s != '(')
				strcpy(fname, "?");
		}
	}
	if(body)
		JS_ReleaseString(body);
	JS_Release(r);

	sprintf(fpn, "timer$%d", timer_sn + 1);
	if (cc_error)
		debugPrint(3, "compile error on timer %s", fpn);
// Create a timer object.
	to = instantiate(cx, g, fpn, "z$Timer");
	if (JS_IsException(to)) {
		processError(cx);
		JS_Release(fo);
		JS_Release(to);
		debugPrint(5, "timer fail");
		return JS_UNDEFINED;
	}

	JS_SetPropertyStr(cx, to, "ms", JS_NewInt32(cx, n));
	// Keep callback arguments alive with the timer, including for repeated calls.
	// String handlers do not receive arguments.
	if (JS_IsFunction(cx, argv[0]) && argc > 2) {
		JSValue args = JS_NewArray(cx);
		for (int i = 2; i < argc; ++i)
			set_array_element_object(cx, args, i - 2, argv[i]);
		JS_SetPropertyStr(cx, to, "args", args);
	}
// function is contained in an ontimer handler
// don't free fo after this line
	JS_SetPropertyStr(cx, to, "ontimer", fo);
	JS_SetPropertyStr(cx, to, "backlink", JS_NewString(cx, fpn));
	JS_SetPropertyStr(cx, to, "tsn", JS_NewInt32(cx, ++timer_sn));
	domSetsTimeout(n, fname, fpn, isInterval);
	debugPrint(5, "timer out");
// Ref held in window (see backlink) so need to release here to prevent a leak
	JS_Release(to);
        (void) this;
    return JS_NewInt32(cx, timer_sn);
}

static JSValue nat_setTimeout(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	return set_timeout(cx, this, argc, argv, false);
}

static JSValue nat_setInterval(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	return set_timeout(cx, this, argc, argv, true);
}

static JSValue nat_clearTimeout(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    int tsn;
    char timername[20];
    if(!argc || !JS_IsNumber(argv[0]))
        return JS_UNDEFINED;
    JS_ToInt32(cx, &tsn, argv[0]);
    sprintf(timername, "timer$%d", tsn);
    domSetsTimeout(tsn, "-", timername, false);
    (void) this;
    return JS_UNDEFINED;
}

static JSValue nat_win_close(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	i_puts(MSG_PageDone);
// I should probably freeJSContext and close down javascript,
// but not sure I can do that while the js function is still running.
        (void) cx;
        (void) this;
        (void) argc;
        (void) argv;
	return JS_UNDEFINED;
}

static JSValue nat_modtime(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    const char *file = 0;
    int64_t t = 0;
    struct stat buf;
    if (argc > 0 && browseLocal)
        file = JS_ToCString(cx, argv[0]);
    if (file && *file &&
    !stat(file, &buf))
        t = buf.st_mtime;
    if(argc > 0 && browseLocal)
        JS_ReleaseString(file);
    (void) this;
    return JS_NewInt64(cx, t);
}

// find the frame, in the current window, that goes with this.
// Used by document.write to put the html in the right frame.
static Frame *doc2frame(JSValueConst this)
{
	Frame *f;
	for (f = &(cw->f0); f; f = f->next)
		if (f->jslink && JS_VALUE_GET_PTR(*((JSValue*)f->docobj)) == JS_VALUE_GET_PTR(this))
			return f;
	debugPrint(3, "doc2frame can't find frame");
	return 0;
}

static void dwrite(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv, bool newline)
{
	char *s;
	int s_l;
	Frame *f, *save_cf = cf;
	int i;
	s = initString(&s_l);
	for(i=0; i<argc; ++i) {
		const char *h = JS_ToCString(cx, argv[i]);
		if(h) {
			stringAndString(&s, &s_l, h);
			JS_ReleaseString(h);
		}
	}
	if(newline)
		stringAndChar(&s, &s_l, '\n');
	debugPrint(4, "dwrite:%s", s);
	f = doc2frame(this);
	if (!f)
		debugPrint(3, "no frame found for document.write, using the default");
	else {
		if (f != cf)
			debugPrint(4, "document.write on a different frame");
		cf = f;
	}
    dwStart();
    stringAndString(&cf->dw, &cf->dw_l, s);
    dw_flush_conditional();
    cf = save_cf;
}

static JSValue nat_doc_write(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	dwrite(cx, this, argc, argv, false);
	return JS_UNDEFINED;
}

static JSValue nat_doc_writeln(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	dwrite(cx, this, argc, argv, true);
	return JS_UNDEFINED;
}

static Frame *win2frame(JSValueConst this)
{
	Frame *f;
	for (f = &(cw->f0); f; f = f->next)
		if (f->jslink && JS_VALUE_GET_PTR(*((JSValue*)f->winobj)) == JS_VALUE_GET_PTR(this))
			return f;
	debugPrint(3, "win2frame can't find frame");
	return 0;
}

static JSValue nat_parent(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	Frame *current = win2frame(this);
	if(!current)
		return JS_UNDEFINED;
if(current == &(cw->f0))
		return JS_DupValue(cx, *((JSValue*)current->winobj));
	if(!current->frametag) // should not happen
		return JS_UNDEFINED;
        (void) argc;
        (void) argv;
	return JS_DupValue(cx, *((JSValue*)current->frametag->f0->winobj));
}

static JSValue nat_fe(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	Frame *current = win2frame(this);
	if(!current || current == &(cw->f0) || !current->frametag)
		return JS_UNDEFINED;
        (void) argc;
        (void) argv;
	return JS_DupValue(cx, *((JSValue*)current->frametag->jv));
}

static JSValue nat_top(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	jsobjtype w = cw->f0.winobj;
	if(!w) return JS_NULL; // should never happen
        (void) this;
        (void) argc;
        (void) argv;
	return JS_DupValue(cx, *((JSValue*)w));
}

static JSValue nat_fetchHTTP(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    jsInterruptCheck(cx);
    struct i_get g;
    JSValue u;
    const char *incoming_url = JS_ToCString(cx, argv[0]);
/* stop here and check the incoming url. For security reasons,
make sure it isn't scp, sftp, etc. */
    const char *incoming_protocol = getProtURL(incoming_url);
    if(!incoming_protocol ||
    (strcmp(incoming_protocol, "http") && strcmp(incoming_protocol, "https"))) {
        debugPrint(3, "invalid xhr protocol %s", incoming_url);
        JS_ReleaseString(incoming_url);
        u = JS_NewString(cx,  "0\r\n\r\n500\r\n\r\n\r\n\r\ninvalid xhr protocol");
        return u;
    }
    // ok let's go on and get the other args
    const char *incoming_method = JS_ToCString(cx, argv[1]);
    const char *incoming_headers = JS_ToCString(cx, argv[2]);
    const char *incoming_payload = JS_ToCString(cx, argv[3]);
    char *outgoing_xhrheaders = NULL;
    char *outgoing_xhrbody = NULL;
    char *a;
    bool rc, async;
    char *s;
    int s_l;
    int32_t pd; // process the data
    bool dopost = false, dohead = false;

        (void) argc;
    debugPrint(5, "xhr in");
    JS_ToInt32(cx, &pd, argv[4]);
    async = get_property_bool(cx, this, "async");
    if (!down_jsbg) async = false;

    if (incoming_method && stringEqualCI(incoming_method, "post"))
        dopost = true;
    if (incoming_method && stringEqualCI(incoming_method, "head"))
        dohead = true, async = false;
// don't need method any more
    JS_ReleaseString(incoming_method);

    if(incoming_payload && *incoming_payload && dopost) {
        if(pd == 0) {
                createFormattedString(&a, "%s\1%s",
            incoming_url, incoming_payload);
        } else if(pd == 1) {
                createFormattedString(&a, "%s\1`b64+%s",
            incoming_url, incoming_payload);
        } else {
        a = cloneString(incoming_url);
        }
    } else {
    a = cloneString(incoming_url);
    }
    JS_ReleaseString(incoming_payload);
    JS_ReleaseString(incoming_url);
    incoming_url = a; // now it's our allocated string

    debugPrint(3, "xhr send %s", incoming_url);

    const char *altsource = fetchReplace(incoming_url);
    if(altsource) async = false;

// async and sync are completely different pathways
    if (async) {
// I'm going to put the tag in cf, the current frame, and hope that's right,
// hope that xhr runs in a script that runs in the current frame.
        Tag *t =     newTag(cf, "object");
        t->deleted = true; // do not render this tag
        t->step = 3;
        t->async = true;
        t->inxhr = true;
        t->f0 = cf;
        connectTagObject(t, JS_DupValue(cx, this));
// This routine will return, and javascript might stop altogether; do we need
// to protect this object from garbage collection?
// No - because t->jv will protect it until it runs.
        t->href = (char*)incoming_url;
// t now has responsibility for incoming_url
        t->custom_h = emptyString;
        if(JS_IsString(argv[2]))
            t->custom_h = cloneString(incoming_headers);
        JS_ReleaseString(incoming_headers);
        scriptOnTimer(t);
        pthread_create(&t->loadthread, NULL, httpConnectBack3,
                   (void *)t);
        t->threadcreated = true;
        return JS_NewString(cx, "async");
    }

    memset(&g, 0, sizeof(g));
    g.thisfile = cf->fileName;
    g.uriEncoded = true;
    g.url = incoming_url;
    g.custom_h = incoming_headers;
    g.headers_p = &outgoing_xhrheaders;
// xhr gets data for javascript,
// you should never intercept it with a plugin or a download
// These are already false because of memset above, I'm just sayin...
    g.down_ok = g.pg_ok = false;
    g.headrequest = dohead;
// Do you want to use your own version of a script, with tracing etc?
// If the url is reliable, you can put an entry in jslocal, and it will be
// honored here, but, you won't get the http headers, such as content-type,
// which could be important for the functioning of the website.
    if(altsource) {
        debugPrint(3, "xhr uses %s", altsource);
        int templength;
        rc = fileIntoMemory(altsource, &g.buffer, &templength, 0);
        g.length = templength;
        g.code = 200;
// see if we can infer content type
        const char *v = strrchr(altsource, '.');
         int ol;
        outgoing_xhrheaders = initString(&ol);
        stringAndString(&outgoing_xhrheaders, &ol, "Content-Type: text/");
        if(stringEqual(v, ".js"))
            stringAndString(&outgoing_xhrheaders, &ol, "javascript");
        else if(stringEqual(v, ".css"))
            stringAndString(&outgoing_xhrheaders, &ol, "css");
        else if(stringEqual(v, ".html"))
            stringAndString(&outgoing_xhrheaders, &ol, "html");
        else if(stringEqual(v, ".xml"))
            stringAndString(&outgoing_xhrheaders, &ol, "xml");
        else
            stringAndString(&outgoing_xhrheaders, &ol, "unknown");
        stringAndString(&outgoing_xhrheaders, &ol, "\r\nContent-Length: ");
        stringAndLongLong(&outgoing_xhrheaders, &ol, g.length);
        stringAndString(&outgoing_xhrheaders, &ol, "\r\n\r\n");
    } else {
        rc = httpConnect(&g);
    }
    outgoing_xhrbody = g.buffer;
    JS_ReleaseString(incoming_headers);
    if (outgoing_xhrheaders == NULL)
        outgoing_xhrheaders = emptyString;
    if (outgoing_xhrbody == NULL)
        outgoing_xhrbody = emptyString;
    s = initString(&s_l);
    stringAndNum(&s, &s_l, rc);
    stringAndString(&s, &s_l, "\r\n\r\n");
    stringAndNum(&s, &s_l, g.code);
    stringAndString(&s, &s_l, "\r\n\r\n");
    stringAndString(&s, &s_l, g.cfn ? g.cfn : incoming_url);
    cnzFree(incoming_url);
    nzFree(g.cfn);
    stringAndString(&s, &s_l, "\r\n\r\n");
    stringAndString(&s, &s_l, outgoing_xhrheaders);
    nzFree(outgoing_xhrheaders);
    stringAndString(&s, &s_l, outgoing_xhrbody);
    nzFree(outgoing_xhrbody);
    nzFree(g.referrer);

    debugPrint(5, "xhr out");
    u = JS_NewString(cx, s);
    nzFree(s);
    return u;
}

static JSValue nat_playAudio(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	jsInterruptCheck(cx);
	struct i_get g;
	char *url = get_property_url(cx, this, false);
	char *result;
	bool save_bg = down_bg;
	memset(&g, 0, sizeof(g));
	g.thisfile = cf->fileName;
	g.uriEncoded = true;
	g.pg_ok = pluginsOn, g.playonly = true;
// in case you would rather download it and control it yourself
	g.down_ok = true;
// If you want to download it, it shouldn't be done in background
	down_bg = false;
	g.url = url;
	debugPrint(3, "audio connect to %s", url);
	httpConnect(&g);
	down_bg = save_bg;
	nzFree(g.cfn);
	nzFree(g.referrer);
	nzFree(url);
	result = g.buffer;
// if result is there, then we didn't play it by plugin, and we didn't download it.
// The sound is in our hand but what are we suppose to do with it??
	if(result) debugPrint(3, "don't know what to do with audio result length %lld", g.length);
	nzFree(result);
        (void) argc;
        (void) argv;
	return JS_UNDEFINED;
}

static JSValue nat_resolveURL(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    const char *base = JS_ToCString(cx, argv[0]);
    const char *rel = JS_ToCString(cx, argv[1]);
    char *outgoing_url;
    JSValue u;
    outgoing_url = resolveURL(base, rel);
    if (outgoing_url == NULL) outgoing_url = emptyString;
    JS_ReleaseString(base);
    JS_ReleaseString(rel);
    u = JS_NewString(cx, outgoing_url);
    nzFree(outgoing_url);
    (void) this;
    (void) argc;
    return u;
}

static JSValue nat_formSubmit(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    Tag *t = tagFromObject(cx, this);
    if(t && t->action == TAG_FORM) {
        debugPrint(3, "submit form tag %d", t->seqno);
        domSubmitsForm(t, false);
    } else {
        debugPrint(3, "submit form tag not found");
    }
    (void) cx;
    (void) argc;
    (void) argv;
    return JS_UNDEFINED;
}

static JSValue nat_formReset(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
    Tag *t = tagFromObject(cx, this);
    if(t && t->action == TAG_FORM) {
        debugPrint(3, "reset form tag %d", t->seqno);
        domSubmitsForm(t, true);
    } else {
        debugPrint(3, "reset form tag not found");
    }
    (void) cx;
    (void) argc;
    (void) argv;
    return JS_UNDEFINED;
}

/*********************************************************************
Maintain a copy of the cookie string that is relevant for this web page.
Include a leading semicolon, looking like
; foo=73838; bar=j_k_qqr; bas=21998999
The setter folds a new cookie into this string,
and also passes the cookie back to edbrowse to put in the cookie jar.
*********************************************************************/

static char *cookieCopy;
static int cook_l;

static void startCookie(void)
{
	const char *url = cf->fileName;
	bool secure = false;
	const char *proto;
	char *s;
	nzFree(cookieCopy);
	cookieCopy = initString(&cook_l);
	stringAndString(&cookieCopy, &cook_l, "; ");
	if (url) {
		proto = getProtURL(url);
		if (proto && stringEqualCI(proto, "https"))
			secure = true;
		findcookies(&cookieCopy, &cook_l, url, secure);
		if (memEqualCI(cookieCopy, "; cookie: ", 10)) {	// should often happen
			strmove(cookieCopy + 2, cookieCopy + 10);
			cook_l -= 8;
		}
		if ((s = strstr(cookieCopy, "\r\n"))) {
			*s = 0;
			cook_l -= 2;
		}
	}
}

// This doesn't work properly it you get or set frames[0].document.cookie
// Fix this some day!
static JSValue nat_getcook(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
        (void) this;
        (void) argc;
        (void) argv;
	startCookie();
	return JS_NewString(cx, cookieCopy);
}

static JSValue nat_setcook(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	const char *newcook = JS_ToCString(cx, argv[0]);
        (void) this;
        (void) argc;
	debugPrint(5, "cook in");
	if (newcook) {
		const char *s = strchr(newcook, '=');
		if(s && s > newcook) {
			JSValue v = JS_GetPropertyStr(cx, *((JSValue*)cf->docobj), "URL");
			const char *u = JS_ToCString(cx, v);
			receiveCookie(u, newcook);
			JS_ReleaseString(u);
			JS_Release(v);
		}
	}
	JS_ReleaseString(newcook);
	debugPrint(5, "cook out");
	return JS_UNDEFINED;
}

static JSValue nat_css_start(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
// The selection string has to be allocated - css will use it in place,
// then free it later.
    int32_t n;
    const char *s;
    bool dosheets;
        (void) this;
        (void) argc;
    JS_ToInt32(cx, &n, argv[0]);
    s = JS_ToCString(cx, argv[1]);
    dosheets = JS_ToBool(cx, argv[2]);
    cssDocLoad(n, cloneString(s), dosheets);
    JS_ReleaseString(s);
    return JS_UNDEFINED;
}

// turn an array of html tags into an array of objects.
static JSValue objectize(JSContext *cx, Tag **tlist)
{
    int i, j;
    const Tag *t;
    JSValue a = JS_NewArray(cx);
    if(!tlist)
        return a;
    for (i = j = 0; (t = tlist[i]); ++i) {
        if (!t->jslink) continue; // should never happen
        set_array_element_object(cx, a, j, *((JSValue*)t->jv));
        ++j;
    }
    return a;
}

// Turn start into a tag, or 0 if start is doc or win for the current frame.
// Return false if we can't turn it into a tag within the current window.
static bool rootTag(JSContext *cx, JSValue start, Tag **tp)
{
	Tag *t;
	*tp = 0;
	if(JS_IsUndefined(start) ||
	JS_VALUE_GET_PTR(start) == JS_VALUE_GET_PTR(*((JSValue*)cf->winobj)) ||
	JS_VALUE_GET_PTR(start) == JS_VALUE_GET_PTR(*((JSValue*)cf->docobj)))
		return true;
	t = tagFromObject(cx, start);
	if(!t)
		return false;
	*tp = t;
	return true;
}

// querySelectorAll
static JSValue nat_qsa(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	jsInterruptCheck(cx);
	JSValue start = JS_UNDEFINED, a;
	Tag **tlist, *t;
	const char *selstring = JS_ToCString(cx, argv[0]);
	if (argc >= 2) {
		if (JS_IsObject(argv[1]))
			start = argv[1];
	}
	if (JS_IsUndefined(start))
		start = this;
// node.querySelectorAll makes this equal to node.
// If you just call querySelectorAll, this is undefined.
// Then there's window.querySelectorAll and document.querySelectorAll
// rootTag() checks for all these cases.
	if(!rootTag(cx, start, &t)) {
		a = objectize(cx, 0);
	} else {
		tlist = querySelectorAll(selstring, t);
		a = objectize(cx, tlist);
		nzFree(tlist);
	}
	JS_ReleaseString(selstring);
	return a;
}

// querySelector
static JSValue nat_qs(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	jsInterruptCheck(cx);
	JSValue start = JS_UNDEFINED;
	Tag *t;
	const char *selstring = JS_ToCString(cx, argv[0]);
	if (argc >= 2) {
		if (JS_IsObject(argv[1]))
			start = argv[1];
	}
	if (JS_IsUndefined(start))
		start = this;
	if(!rootTag(cx, start, &t)) {
		JS_ReleaseString(selstring);
/* I'm not sure if this ever happens in the wild but I'm assuming the same as
for a non-match here and returning null as code seems to explicitly check for
that. */
		return JS_NULL;
	}
	t = querySelector(selstring, t);
	JS_ReleaseString(selstring);
	if(t && t->jslink)
		return JS_DupValue(cx, *((JSValue*)t->jv));
	return JS_NULL;
}

// querySelector0
static JSValue nat_qs0(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	jsInterruptCheck(cx);
	JSValue start;
	Tag *t;
	bool rc;
	const char *selstring = JS_ToCString(cx, argv[0]);
        (void) argc;
	start = this;
	if(!rootTag(cx, start, &t)) {
		JS_ReleaseString(selstring);
		return JS_FALSE;
	}
	rc = querySelector0(selstring, t);
	JS_ReleaseString(selstring);
	return JS_NewBool(cx, rc);
}

static JSValue nat_cssApply(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	jsInterruptCheck(cx);
	int32_t n, pe;
	JSValue node = argv[1];
	Tag *t;
	JS_ToInt32(cx, &n, argv[0]);
	JS_ToInt32(cx, &pe, argv[2]);
	t = tagFromObject(cx, node);
	if(t)
		cssApply(n, t, pe);
	else
		debugPrint(3, "eb$cssApply is passed an object that does not correspond to an html tag");
        (void) this;
        (void) argc;
	return JS_UNDEFINED;
}

static JSValue nat_cssText(JSContext * cx, JSValueConst this, int argc, JSValueConst *argv)
{
	const char *rulestring = JS_ToCString(cx, argv[0]);
	cssText(rulestring);
	JS_ReleaseString(rulestring);
        (void) this;
        (void) argc;
	return JS_UNDEFINED;
}

static int JSRuntimeJobIndex;

/*********************************************************************
Ok, I have some splainin to do.
The quickjs function JS_ExecutePendingJob() executes the next pending job,
usually from a Promise call. It could be in any context.
We have no control over that.
Thus it could be a promise call from any edbrowse frame in any session.
That's not enough control for us, for many reasons.
1. I employ two very important global variables, which is bad programming ik,
but this is a part time volunteer gig and sometimes I'm lazy.
Somehow, cw and cf have to be set before the job runs,
the current window and the current frame,
or our side effects, like innerHTML, won't work properly.
I have to call frameFromContext before the job runs, somewhere
inside JS_ExecutePendingJob().
Alternatively, I could call frameFromContext from *all* of my native methods,
that is, you go from js into the edbrowse world and I make sure cf and cw
are set correctly, but that's kind of a pain.
On the other hand, trying to get inside of the quickjs function,
which is suppose to be opaque to me, has its own risks. Well let's continue.
2. If an edbrowse session quits, I should clean up and throw away
any pending jobs associated with that context.
In fact, having those jobs run could be quite risky.
I clean up the timers, but timers are my own creation so that's easy.
Again, I have to dip into the internal list of pending jobs if I am to do this.
3. In a perfect world, I would skip over jobs in contexts
that have been pushed onto the edbrowse stack.
Windows that are pushed into the background, like control z.
So I have to go from context to window, and if that window isn't at the top of the stack,
just skip it for now, cause it may pop up to the top of the stack later
via the ^ command.
All this together compels me to try to get inside of JS_ExecutePendingJob().
You'll see below I copied their code, so I can modify it;
I call it my_ExecutePendingJobs().
Plural, because I run all the pending jobs, not just the next one.
Ok, but I have to bring in some other machinery to support it.
I copied some primitives for managing linked lists, from list.h,
and they are remarkably similar to the ones I invented for edbrowse.
Their list_empty is my listEmpty, exactly the same code.
Great minds think alike.
There is a lot of code from the js project that I copy, I can only hope,
in the parlance of evolution, that such code is highly conserved.
Cause if it mutates, boy we're in trouble!
Now, the real problem is the JSRuntime. The API leaves it opaque,
struct JSRuntime, with no mention of the members.
I have to know where, in this structure, to find the list of jobs.
And that could change version to version.
So, gross as it is, I enqueue a job, and look for a change in this structure.
I assume the change occurs somewhere between struct+64 and struct+512.
If nothing changes, I can't run any promise code, and many websites won't work.
In that event you will be alerted at debug level 1 or higher.
If I find the member that has changed, you will be alerted at debug level 3.
the list has moved from 152 to 328 as the structure evolved over the years.
I hope it doesn't stray too much farther.
The real risk here is, I could glom onto a change that isn't the jobs queue.
Wild pointers that go off to other structures.
At that point the program will blow up bigtime.
This is all a lot more involved than it should be.
Ok, here is some necessary stuffe from quickjs/list.h.
*********************************************************************/

struct list_head {
    struct list_head *prev;
    struct list_head *next;
};

#define list_entry(el, type, member) \
    ((type *)((uint8_t *)(el) - offsetof(type, member)))
#define list_empty(l) ((l)->next == (l))
#define list_for_each(el, head) \
  for(el = (head)->next; el != (head); el = el->next)
#define list_for_each_safe(el, el1, head)                \
    for(el = (head)->next, el1 = el->next; el != (head); \
        el = el1, el1 = el->next)

static inline void list_del(struct list_head *el)
{
    struct list_head *prev, *next;
    prev = el->prev;
    next = el->next;
    prev->next = next;
    next->prev = prev;
    el->prev = NULL; /* fail safe */
    el->next = NULL; /* fail safe */
}

typedef struct JSJobEntry {
    struct list_head link;
    JSContext *ctx;
    JSJobFunc *job_func;
    int argc;
    JSValue argv[];
} JSJobEntry;

/* Pending Jobs called from:
1. The polling timer, with limit > 0.
2. Browsing just before deferred scripts, with current = true.
3. Freeing a context, with freeing_context not null.
4. From the native method pendingJobs().
In (1), running a job moves cw and cf to the frame that owns it,
and we don't put them back, so the caller has to restore them.
In (2), cw and cf are valid, and should hold steady.
In (3), cw and cf might not be valid.
In (4), cw and cf are valid, but might move, and should be restored.
Parameters:
limit, return after this many jobs are run. 0 means no limit.
current, only run jobs in the current window current frame */
int my_ExecutePendingJobs(int limit, bool current)
{
    if(!JSRuntimeJobIndex) return 0; // we couldn't find the pending queue

    JSContext *ctx;
    JSValue res, g, v, arg1native;
    JSJobEntry *e;
    struct list_head *l, *l1;
    int i, cnt = 0;
    struct list_head *jl = (struct list_head *)((char*)jsrt + JSRuntimeJobIndex);

// high runner case
    if (list_empty(jl)) return 0;

// step through the jobs
    list_for_each_safe(l, l1, jl) {
/* stop now and then to let the user interact with edbrowse unless we're
cleaning up when we really want to run all the finalizers */
        if(limit && cnt == limit) break;
        e = list_entry(l, JSJobEntry, link);
        ctx = e->ctx;
        if (freeing_context) {
            if(ctx != freeing_context) continue;
        }  else if(current) {
            if(ctx != cf->cx) continue;
            // now cw and cf remain in place and we're ready to run this job
        } else {
            if(!frameFromContext(ctx)) {
                // this is bad, no frame found for this context
                if(ctx == mwc)
                    debugPrint(3, "frameFromContext finds master window");
                else {
                    debugPrint(3, "frameFromContext cannot find a frame for pointer %p", ctx);
                    debugPrint(3, "It is not safe to run this job (%d arguments), nor free it!", e->argc);
                    list_del(&e->link);
                }
                continue;
            }
            // cw and cf have been set and we're ready to run this job
        }

// Browsing a new web page in the current session pushes the old one, like ^z
// in Linux. Only run jobs at the top of the session stack.
// This is for the polling timer only, indicated by limit > 0.

        if(limit &&  sessionList[cw->sno].lw != cw) continue;

        if(debugLevel >= 3) {
            int jj = -1; // -1 = we're freeing the context
            char pending_with_argc[40];
            sprintf(pending_with_argc, "pending job with %d arguments", e->argc);
// job type is a guess based on our experience with quickjs; it could be wrong
            char *job_type = pending_with_argc;
            const char *error_msg = 0;
            if(e->argc == 1) job_type = "microtask";
            if(e->argc == 2) job_type = "finalizer";
            if(e->argc == 3) job_type = "promise cleanup";
            if(e->argc == 5) {
                if(JS_IsUndefined(e->argv[2])) job_type = "promise empty";
                else {
                    job_type = "promise";
                    if(JS_IsObject(e->argv[4])) {
                        g = JS_GetGlobalObject(ctx);
                        v = JS_GetPropertyStr(ctx, g, "Error");
                        if(JS_IsInstanceOf(ctx, e->argv[4], v)) {
                            job_type = "promise error";
                            error_msg = JS_ToCString(ctx, e->argv[4]);
                        }
                        JS_Release(v);
                        JS_Release(g);
                    }
                }
            }
// $pjobs is pending jobs, push this one onto the array.
// Nobody ever cleans these up, which is why we only do it at debug 3.
// But no point pushing pending jobs when we're going to free the context
            if (!freeing_context) {
                g = JS_GetGlobalObject(ctx);
                v = JS_GetPropertyStr(ctx, g, "$pjobs");
                jj = get_property_number(ctx, v, "length");
// promise has argc = 5, microtask has argc = 1
                if(e->argc > 2)
                    set_array_element_object(ctx, v, jj, e->argv[2]);
                else if(e->argc)
                    set_array_element_object(ctx, v, jj, e->argv[0]);
                else
                    set_array_element_object(ctx, v, jj, JS_UNDEFINED);
                JS_Release(v);
                v = JS_GetPropertyStr(ctx, g, "$pjobsa");
                if(e->argc == 5)
                    set_array_element_object(ctx, v, jj, e->argv[4]);
                else if(e->argc == 2)
                    set_array_element_object(ctx, v, jj, e->argv[1]);
                else
                    set_array_element_object(ctx, v, jj, JS_UNDEFINED);
                JS_Release(v);
                JS_Release(g);
            }
            const char *pbool = ""; // promise bool indicator
// fourth argument to a promise call is bool, believe it is a catch indicator
            if(e->argc == 5 && JS_IsBool(e->argv[3]) &&
            JS_ToBool(ctx, e->argv[3])) pbool = " catch";
            if (jj >= 0) {
                if(error_msg)
                    debugPrint(3, "exec %s(%s)%s for context %d job %d",
                    job_type, error_msg, pbool, cf->gsn, jj);
                else
                    debugPrint(3, "exec %s%s for context %d job %d",
                    job_type, pbool, cf->gsn, jj);
            } else debugPrint(3, "deleting %s because of freeing context %d", job_type, cf->gsn);
            if(error_msg) {
// the message alone seldom says where, so show the stack as well
                const char *stack;
                v = JS_GetPropertyStr(ctx, e->argv[4], "stack");
                if(JS_IsString(v) && (stack = JS_ToCString(ctx, v))) {
                    if(*stack) debugPrint(3, "%s", stack);
                    JS_ReleaseString(stack);
                }
                JS_Release(v);
                JS_ReleaseString(error_msg);
            }
        }

        list_del(&e->link);
        if(!freeing_context) {
            if(debugLevel >= 3 && debugPromise && e->argc == 5) {
                arg1native = e->argv[1];
                g = JS_GetGlobalObject(ctx);
                v = JS_GetPropertyStr(ctx, g, "promiseCatchFunction");
            set_property_object(ctx, g, "promiseCatchFunctionNative", arg1native);
                e->argv[1] = v;
            }
            res = e->job_func(ctx, e->argc, (JSValueConst *)e->argv);
// Promise jobs never seem to return an error. That's why I didn't check for it.
// But MicroTask jobs do. If the called function fails, we see it.
// So I check for that.
            if(!freeing_context && JS_IsException(res)) processError(ctx);
            debugPrint(3, "exec complete");
            JS_Release(res);
            if(debugLevel >= 3 && debugPromise && e->argc == 5) {
                e->argv[1] = arg1native;
                JS_Release(v);
                JS_Release(g);
            }
        }
        ++cnt;
        for(i = 0; i < e->argc; i++)
            JS_Release(e->argv[i]);
        js_free(ctx, e);
    }

    return cnt;
}

// don't need these quick macros any more
#undef list_for_each
#undef list_for_each_safe
#undef list_empty
#undef list_entry
#undef offsetof

/*********************************************************************
postMessage() puts a message on a queue, and the target window processes
it later. Well this is later.
Run through the foreground windows and use onmessage() to process those messages.
It's vital we set cw and cf, as we did above, so everything runs
in the target window, especially building new DOM elements within the tree,
by DOM calls or innerHTML etc.
*********************************************************************/

bool my_ExecutePendingMessages(void)
{
	int i;
	JSContext *cx;
	bool rc = false;
// This mucks with cw and cf, the calling routine must preserve them.
	for (i = 1; i <= maxSession; ++i) {
		if(!(cw = sessionList[i].lw) ||
		!cw->browseMode)
			continue;
		for (cf = &(cw->f0); cf; cf = cf->next) {
// javascript has to be set up for this particular frame
			if(!cf->jslink)
				continue;
			cx = cf->cx;
			rc |= run_function_bool(cx, *(JSValue*)cf->winobj, "onmessage$$running");
		}
	}
	return rc;
}

/*********************************************************************
Polyfill.port.postMessage() puts a message on a queue, and the target window
processes it later. Well this is later.
Run through the foreground windows, and the polyfill registry,
to process any messages.
It's vital we set cw and cf, as we did above, so everything runs
in the target window, especially building new DOM elements within the tree,
by DOM calls or innerHTML etc.
*********************************************************************/

bool my_ExecutePendingMessagePorts(void)
{
    int i, j, length, owner;
    char *owner_string;
    JSContext *cx0;
    Frame *f0, *f1;
    JSValue g, ra;
    bool rc = false;
// This mucks with cw and cf, the calling routine must preserve them.
    for (i = 1; i <= maxSession; ++i) {
        if(!(cw = sessionList[i].lw) ||
        !cw->browseMode)
            continue;
        for (f0 = &(cw->f0); f0; f0 = f0->next) {
// javascript has to be set up for this particular frame
            if(!f0->jslink)
                continue;
            cx0 = f0->cx;
// grab the message channel registry for this frame
            g = *(JSValue*)f0->winobj;
            ra = JS_GetPropertyStr(cx0, g, "mp$registry");
            if(!JS_IsArray(ra)) {
// no registry, don't do anything.
// This should never happen.
                JS_Release(ra);
                debugPrint(3, "context %d has no mp$registry", f0->gsn);
                continue;
            }
// step through the ports in the registry
            length = get_arraylength(cx0, ra);
            for (j = 0; j < length; ++j) {
                JSValue port = get_array_element_object(cx0, ra, j);
// allow for a web worker context such as 1w17
                owner_string = get_property_string(cx0, port, "eb$ctx");
                owner = -1;
                if(isdigit(owner_string[0])) owner = atoi(owner_string);
                nzFree(owner_string);
// find the frame that owns this port
                for (f1 = &(cw->f0); f1; f1 = f1->next)
                    if(f1->gsn == owner) break;
                if(f1) { // ok
                    if(f1->jslink && f1->cx) {
                        cf = f1; // set current frame
                        rc |= run_function_bool(cf->cx, port, "onmessage$$running");
                    }
                } else {
                    debugPrint(3, "no frame for MessagePort.context %d", owner);
                }
                JS_Release(port);
            }
            JS_Release(ra);
        }
    }
    return rc;
}

// We don't use this function any more
static JSValue nat_jobs(JSContext *cx, JSValueConst this, int argc, JSValueConst *argv)
{
	Window *save_cw = cw;
	Frame *save_cf = cf;
        (void) cx;
        (void) this;
        (void) argc;
        (void) argv;
	my_ExecutePendingJobs(0, false);
	my_ExecutePendingMessages();
	my_ExecutePendingMessagePorts();
	cw = save_cw, cf = save_cf;
	return JS_UNDEFINED;
}

// bgarbage collect, strictly for debugging
static JSValue nat_gc(JSContext *cx, JSValueConst this, int argc, JSValueConst *argv)
{
    (void) cx;
    (void) this;
    (void) argc;
    (void) argv;
    JS_RunGC(jsrt);
    return JS_UNDEFINED;
}

typedef JSValue native_fn(JSContext *cx, JSValueConst this, int argc, JSValueConst *argv);
struct native_descriptor {
    const char *name;
    native_fn *f;
    int argc;
    int properties;
};

static const struct native_descriptor native_list[] = {
    {"natok",  nat_ok, 1, 0},
    {"cssAllowable",  nat_allow_css, 0, 0},
    {"my$win",  nat_mywin, 0, 0},
    {"my$doc",  nat_mydoc, 0, 0},
    {"eb$getcook",  nat_getcook, 0, 0},
    {"eb$setcook",  nat_setcook, 1, 0},
    {"puts",  nat_puts, 1, 0},
    {"wlf",  nat_wlf, 2, 0},
    {"makeBoundary",  nat_makeBoundary, 0, 0},
    {"eb$voidfunction",  nat_void, 0, 0},
    {"eb$nullfunction",  nat_null, 0, 0},
    {"eb$truefunction",  nat_true, 0, 0},
    {"eb$falsefunction",  nat_false, 0, 0},
    {"db$flags",  nat_dbf, 0, 0},
    {"logputs",  nat_logputs, 2, 0},
    {"eb$random",  nat_random, 1, 0},
    {"eb$zip",  nat_zip, 3, 0},
    {"eb$timezone",  nat_timezone, 0, 0},
    {"eb$tzoffset",  nat_tzoffset, 2, 0},
    {"eb$zonelist",  nat_zonelist, 0, 0},
    {"prompt",  nat_prompt, 2, JS_PROP_ENUMERABLE|JS_PROP_WRITABLE|JS_PROP_CONFIGURABLE},
    {"confirm",  nat_confirm, 1, JS_PROP_ENUMERABLE|JS_PROP_WRITABLE|JS_PROP_CONFIGURABLE},
    {"color2rgb",  nat_rgb, 1, 0},
    {"win$close",  nat_win_close, 0, 0},
    {"fileModTime",  nat_modtime, 1, 0},
    {"resolveURL",  nat_resolveURL, 2, 0},
    {"eb$newLocation",  nat_new_location, 1, 0},
    {"domLinkage",  nat_linkage, 5, 0},
    {"characterDataC",  nat_characterData, 2, 0},
    {"cssDocLoad",  nat_css_start, 2, 0},
    {"eb$cssText",  nat_cssText, 1, 0},
    {"cssApply",  nat_cssApply, 3, 0},
    {"eb$formSubmit",  nat_formSubmit, 0, 0},
    {"eb$formReset",  nat_formReset, 0, 0},
    {"eb$fetchHTTP",  nat_fetchHTTP, 4, 0},
    {"querySelectorAll",  nat_qsa, 2, JS_PROP_WRITABLE|JS_PROP_CONFIGURABLE},
    {"querySelector",  nat_qs, 2, JS_PROP_WRITABLE|JS_PROP_CONFIGURABLE},
    {"querySelector0",  nat_qs0, 1, 0},
    {"eb$getter_cd",  getter_cd, 0, 0},
    {"eb$getter_cw",  getter_cw, 0, 0},
    {"eb$unframe",  nat_unframe, 1, 0},
    {"eb$unframe2",  nat_unframe2, 1, 0},
    {"eb$playAudio",  nat_playAudio, 0, 0},
    {"pendingJobs",  nat_jobs, 0, 0},
    {"set_innerHTML",  nat_set_innerHTML, 2, 0},
    {"set_value",  nat_set_value, 2, 0},
    {"eb$media", nat_media, 1, 0},
    {"setTimeout", nat_setTimeout, 2, JS_PROP_CONFIGURABLE|JS_PROP_WRITABLE | JS_PROP_ENUMERABLE},
    {"clearTimeout", nat_clearTimeout, 1, JS_PROP_CONFIGURABLE|JS_PROP_WRITABLE | JS_PROP_ENUMERABLE},
    {"setInterval", nat_setInterval, 2, JS_PROP_CONFIGURABLE|JS_PROP_WRITABLE | JS_PROP_ENUMERABLE},
    {"clearInterval", nat_clearTimeout, 1, JS_PROP_CONFIGURABLE|JS_PROP_WRITABLE | JS_PROP_ENUMERABLE},
    {"eb$parent", nat_parent, 0, 0},
    {"eb$top", nat_top, 0, 0},
    {"eb$frameElement", nat_fe, 0, 0},
    {"eb$hasFocus", nat_hasFocus, 0, 0},
    {"eb$write", nat_doc_write, 0, 0},
    {"eb$writeln", nat_doc_writeln, 0, 0},
    {"eb$gc", nat_gc, 0, 0},
    {0}
};

static void native_setup(JSContext *cx, JSValue w)
{
    const struct native_descriptor *d = native_list;
    while(d->name) {
        JS_DefinePropertyValueStr(cx, w, d->name,
        JS_NewCFunction(cx, d->f, d->name, d->argc), d->properties);
        ++d;
    }
}

// push pending job onto the queue, just to find the queue.
static JSValue firstPending(JSContext *ctx, int argc, JSValueConst *argv)
{
        (void) ctx;
        (void) argc;
        (void) argv;
	debugPrint(3, "pending queue active");
	return JS_TRUE;
}

/*********************************************************************
There is a serious stackoverflow bug,
that I don't have time or space to describe here.
See http://www.eklhad.net/sov.zip
Thus js_main is global instead of static,
so it can be called from main(), the lowest point in the stack.
If it is called for the first time from a function in .ebrc,
a higher point in the stack, that triggers the bug.
Unfortunately this sets up javascript, whether you are going to use it or not.
*********************************************************************/

void js_main(void)
{
JSValue mwo; // master window object
	JSValue r;
	void **lp;
	size_t jsrt_size;
#define MAX_JSRT 2048
	void *save_jsrt[MAX_JSRT / sizeof(void *)];

	if(js_running)
		return;
	jsrt = JS_NewRuntime();
	if (!jsrt) {
		fprintf(stderr, "Cannot create javascript runtime environment\n");
		return;
	}
	JS_SetModuleLoaderFunc(jsrt, eb_module_normalize, eb_module_loader, NULL);
// Different to our own leak tracking; this is quickjs-ng provided. Note it
// dumps output regardless of debug level.
#ifdef QJS_LEAK_CHECK
        JS_SetDumpFlags(jsrt, JS_DUMP_LEAKS | JS_DUMP_ATOM_LEAKS);
#endif
// default stack size is 256K, which is fine for normal use.
// If we are deminimizing code, the deminimizer is written in javascript,
// and it eats up the stack.
        JS_SetMaxStackSize(jsrt, 2048*1024);
	mwc = JS_NewContext(jsrt);
	mwo = JS_GetGlobalObject(mwc);

    native_setup(mwc, mwo);

	jsSourceFile = 0;
	JS_DefinePropertyValueStr(mwc, mwo, "share", JS_NewInt32(mwc, 2), JS_PROP_ENUMERABLE);
	JS_DefinePropertyValueStr(mwc, mwo, "bp_string", JS_NewString(mwc, bp_string + 1), 0);
	JS_DefinePropertyValueStr(mwc, mwo, "trace_string", JS_NewString(mwc, trace_string + 1), 0);

	// load and execute the shared window
	jsSourceFile = "shared.js";
	jsLineno = 1;
	if (strstr(sharedJS, "bp@(")) {
		const char *s, *u, *v1, *v2;
		bool commapresent;
		int l;
		char *s2 = initString(&l);
		u = s = sharedJS;
		while (true) {
			v1 = strstr(u, "bp@(");
			if (!v1)
				break;
			stringAndBytes(&s2, &l, u, v1 - u);
// The macros for bp and trace start and end with ;
// That keeps them separate from what goes on around them.
// But it also makes it impossible to write exp,exp,bp@(huh),exp
// watch for comma on either side, and if so, omit the ;
			while(l && s2[l-1] == ' ')
				s2[--l] = 0;
			commapresent = (l && s2[l-1] == ',');
			stringAndString(&s2, &l,  bp_string + commapresent);
// paste in the argument to bp@(x)
			v1 = strchr(v1, '(') + 1;
			v2 = strchr(v1, ')');
			stringAndBytes(&s2, &l, v1, v2 - v1);
			stringAndString(&s2, &l, "\");");
			u = ++v2;
			while(*u == ' ') ++u;
			if(*u == ',' || *u == ';') {
// commapresent on the other side, don't need trailing ;
				s2[--l] = 0;
			}
		}
		stringAndString(&s2, &l, u);
		r = JS_Eval(mwc, s2, l,
		jsSourceFile, JS_EVAL_TYPE_GLOBAL);
		nzFree(s2);
	} else {
		r = JS_Eval(mwc, sharedJS, strlen(sharedJS),
		jsSourceFile, JS_EVAL_TYPE_GLOBAL);
	}

// If you want to see the errors, you have to run edbrowse -d3
// cause this stuff starts from main().
	if(JS_IsException(r))
		processError(mwc);
	JS_Release(r);

	jsSourceFile = "demin.js";
	r = JS_Eval(mwc, deminJS, strlen(deminJS),
	jsSourceFile, JS_EVAL_TYPE_GLOBAL);
	if(JS_IsException(r))
		processError(mwc);
	JS_Release(r);

	JS_Release(mwo);

// Copied from js__malloc_usable_size in quickjs-ng cutils.h without win32
// We use the default allocation functions which use malloc etc
// If we ever provide custom allocation functions, or the library switches its
// defaults, this will need to change
// Note here that we are talking about the underlying allocation functions not
// the library's internal allocation mechanism as that is only used after allocating the runtime

#if defined(__APPLE__)
        jsrt_size = malloc_size(jsrt);
#elif defined(__linux__) || defined(__ANDROID__) || defined(__CYGWIN__) || defined(__FreeBSD__) || defined(__GLIBC__)
        jsrt_size = malloc_usable_size((void *)jsrt);
#else
        jsrt_size = 0;
#endif
        debugPrint(4, "quickjs runtime size %lu", jsrt_size);
	if(jsrt_size > MAX_JSRT) {
                debugPrint(3, "quickjs runtime size %lu > limit %lu, falling back to limit", jsrt_size, MAX_JSRT);
		jsrt_size = MAX_JSRT;
            }
// An allocator that doesn't implement usable size leaves us with no safe
// bound, and then we simply don't look. Say so, because the symptom,
// no promises and no post messages, is a long way from the cause.
	if(!jsrt_size)
		debugPrint(1, "Do not know how to find the size of the js runtime allocation, the pending jobs queue cannot be located");

	memcpy(save_jsrt, jsrt, jsrt_size);
	JS_EnqueueJob(mwc, firstPending, 0, NULL);
// Early variables change, related to memory allocation, so start at 64.
// Even if I started at 0, I would determine that they don't point to the jobs
// queue, and move on, and find the queue later.
// A false positive is virtually impossible.
// False negative only if the queue lies beyond our search range,
// or if the 64-bit pointers aren't 8 byte aligned.
// Don't even form the starting pointer unless the runtime is big enough to
// hold a list head at byte 64.
	if(jsrt_size >= 64 + 2 * sizeof(void *)) {
		for(lp = (void**)((char*)jsrt + 64);
		    (char *)(lp + 2) <= (char*)jsrt + jsrt_size; ++lp) {
			if(*lp != save_jsrt[lp - (void**)jsrt]) {
// validate that the list has just this one entry,
// and that the context and function are correct.
// If all these tests pass, it is a virtual guarantee we have found the queue,
// and, we have the right structures for the list container and the job entry.
				JSJobEntry *je = *lp;
				if(je && je == lp[1] && je->ctx == mwc &&
				je->job_func == firstPending) {
					JSRuntimeJobIndex = (char*)lp - (char*)jsrt;
					break;
				}
			}
		}
	}

// start the jobs pending timer
	if(JSRuntimeJobIndex) {
		JSContext *job_cx;
			debugPrint(3, "pending jobs queue found at location %d", JSRuntimeJobIndex);
// We can't run this job, because it isn't in a proper frame or window.
// The error message might confuse, so let quick run the job.
		JS_ExecutePendingJob(jsrt, &job_cx);
		domSetsTimeout(350, "@@pending", 0, true);
	} else {
		debugPrint(1, "pending jobs queue could not be found, promise jobs and post messages will not run!");
	}
	js_running = true;
}

static void createJSContext_0(Frame *f)
{
	JSContext * cx;
	JSValue g;
	if(!js_running)
		return;
	cx = f->cx = JS_NewContext(jsrt);
	if (!cx)
		return;

// quickjs-ng supports DOMException but doesn't add it to all contexts
        if (JS_AddIntrinsicDOMException(cx)) {
            f->cx = NULL;
            JS_FreeContext(cx);
            return;
        }
	if(debugLevel == 3)
		debugPrint(3, "create js context %d", f->gsn);
	if(debugLevel >= 4)
		debugPrint(4, "create js context %d pointer %p",
		f->gsn, cx);
// the global object, which will become window,
// and the document object.
	f->winobj = allocMem(sizeof(JSValue));
	*((JSValue*)f->winobj) = g = JS_GetGlobalObject(cx);
// link to the master window
	JS_DefinePropertyValueStr(cx, g, "mw$", JS_GetGlobalObject(mwc), 0);

    native_setup(cx, g);

// The sequence is to set f->fileName, then createContext(), so for a short time,
// we can rely on that variable.
// Let's make it more permanent, per context.
// Has to be nonwritable for security reasons.
// Could be null, e.g. an empty frame, but we can't pass null to quick.
	JS_DefinePropertyValueStr(cx, g, "eb$ctx", JS_NewInt32(cx, f->gsn), 0);
}

static void setup_window_2(void);
void createJSContext(Frame *f)
{
	if (!allowJS)
		return;
	js_main();
	if(!js_running) {
		i_puts(MSG_JSEngineRun);
		return;
	}
	createJSContext_0(f);
	if (f->cx) {
		f->jslink = true;
		setup_window_2();
	} else {
		i_puts(MSG_JavaContextError);
	}
}

static void setup_window_2(void)
{
    JSContext *cx = cf->cx; // current context
    JSValue w = *((JSValue*)cf->winobj); // window object
    JSValue d;
    JSValue nav; // navigator object
    JSValue navpi; // navigator plugins
    JSValue navmt; // navigator mime types
    JSValue hist; // history object
    struct MIMETYPE *mt;
    struct utsname ubuf;
    int i;
    char save_c;

    set_property_object(cx, w, "window", w);

/* the js window/document setup script.
 * These are all the things that do not depend on the platform,
 * OS, configurations, etc. */
    jsRunScriptWin(startWindowJS, "startwindow.js", 1);

    d = JS_GetPropertyStr(cx, w, "document");
    cf->docobj = allocMem(sizeof(JSValue));
    *((JSValue*)cf->docobj) = d;
// we are responsible for this js value, and will be using it
// as long as this frame exists.

    nav = get_property_object(cx, w, "navigator");
    if (JS_IsUndefined(nav))
        return;
/* some of the navigator is in startwindow.js; the runtime properties are here. */
    set_property_string(cx, nav, "userLanguage", supported_languages[eb_lang]);
    set_property_string(cx, nav, "language", eb_language);
    set_property_string(cx, nav, "appVersion", version);
    set_property_string(cx, nav, "vendorSub", version);
    set_property_string(cx, nav, "userAgent", currentAgent);
    uname(&ubuf);
    set_property_string(cx, nav, "oscpu", ubuf.sysname);
    set_property_string(cx, nav, "platform", ubuf.machine);

/* Build the array of mime types and plugins,
 * according to the entries in the config file. */
    navpi = get_property_object(cx, nav, "plugins");
    navmt = get_property_object(cx, nav, "mimeTypes");
    if (JS_IsUndefined(navpi) || JS_IsUndefined(navmt))
        return;
    mt = mimetypes;
    for (i = 0; i < maxMime; ++i, ++mt) {
        int len;
// po is the plugin object and mo is the mime object
// This structure isn't really right.
        JSValue po = instantiate_array_element(cx, navpi, i, 0);
        JSValue mo = instantiate_array_element(cx, navmt, i, 0);
        if (JS_IsUndefined(po) || JS_IsUndefined(mo))
            return;
        set_property_object(cx, mo, "enabledPlugin", po);
        if(mt->type) {
            set_property_string(cx, mo, "type", mt->type);
        set_property_object(cx, navmt, mt->type, mo);
        }
        if(mt->desc)
            set_property_string(cx, mo, "description", mt->desc);
        if(mt->suffix)
            set_property_string(cx, mo, "suffixes", mt->suffix);
/* I don't really have enough information from the config file to fill
 * in the attributes of the plugin object.
 * I'm just going to fake it.
 * Description will be the same as that of the mime type,
 * and the filename will be the program to run.
 * No idea if this is right or not. */
        if(mt->desc)
            set_property_string(cx, po, "description", mt->desc);
        set_property_string(cx, po, "filename", mt->program);
// For the name, how about the program without its options?
        len = strcspn(mt->program, " \t");
        save_c = mt->program[len];
        mt->program[len] = 0;
        set_property_string(cx, po, "name", mt->program);
        mt->program[len] = save_c;
        set_property_number(cx, po, "length", 1);
        set_property_object(cx, po, "0", mo);
        JS_Release(mo);
        JS_Release(po);
    }
    JS_Release(navpi);
    JS_Release(navmt);
    JS_Release(nav);

    hist = get_property_object(cx, w, "history");
    if (JS_IsUndefined(hist))
        return;
    set_property_string(cx, hist, "current", cf->fileName);
    JS_Release(hist);

    set_property_string(cx, d, "referrer", cw->referrer);
    char *wpc; // webpage with secret code
    createFormattedString(&wpc, "Wp`Set@%s", cf->fileName);
    set_property_string(cx, w, "location", wpc);
    set_property_string(cx, d, "location", wpc);
    free(wpc);
    set_property_string(cx, d, "domain", getHostURL(cf->fileName));
}

void freeJSContext(Frame *f)
{
    if (!f->jslink) return;
    Window *save_cw = cw;
    Frame *save_cf = cf;
    debugPrint(3, "begin js context cleanup for %d", f->gsn);
    freeing_context = f->cx;
/* This looks mad on paper because it appears that we're going to lose our
document and window objects as well as the context. However, from reading the
quick code, the document and window objects as returned to us are both just
references so all this does is decrease the ref counts by 1.
Also note that, when running pending jobs, values referenced by the job args have their ref counts incremented so, even if something really odd is going on,
they'll still be live for the purposes of that job function call.
*/
    JS_Release(*((JSValue*)f->docobj));
    JS_Release(*((JSValue*)f->winobj));

/* Run GC explicitly prior to freeing the frame to at least have a chance of
catching the finalisers. This actually runs over the whole runtime but js is
single-threaded so we should be good */
    JS_RunGC(jsrt);
/* quick uses pending jobs for finalizers; when freeing a context we simply
clean up the pending jobs rather than run them as doing so is unsafe */
    my_ExecutePendingJobs(0, false);
/* This will either free the context or decrease its ref count so it can go on
a future GC run. There's a possibility that what we need to do is check the
liveness of the context and do something equivalent to the above in case
someone's placed a finalisation registry on the global object but I'm not sure what they'd be expecting in that event.
*/
    JS_FreeContext(f->cx);
// Run the GC again in case freeing the context allows any objects to be freed
    JS_RunGC(jsrt);
/* No need to clean pending jobs again; if there's some path where pending jobs
are created by the above gc run they'll go away at some point */
    debugPrint(3, "complete js context cleanup for %d", f->gsn);
    cssFrameFree(f);
    free(f->winobj);
    free(f->docobj);
    f->winobj = f->docobj = f->cx = 0;
    f->jslink = false;
    freeing_context = NULL;
    cw = save_cw, cf = save_cf;
}

static bool has_property(JSContext *cx, JSValueConst parent, const char *name)
{
	JSAtom a = JS_NewAtom(cx, name);
	bool l = JS_HasProperty(cx, parent, a);
	JS_FreeAtom(cx, a);
	return l;
}

bool has_property_t(const Tag *t, const char *name)
{
	if(!t->jslink || !allowJS)
		return false;
	return has_property(t->f0->cx, *((JSValue*)t->jv), name);
}

bool has_property_win(const Frame *f, const char *name)
{
	if(!f->jslink || !allowJS)
		return false;
	return has_property(f->cx, *((JSValue*)f->winobj), name);
}

// Functions that help decorate the DOM tree, called from decorate.c.

void establish_js_option(Tag *t, Tag *sel, Tag *og)
{
    bool is_dl = (sel->action == TAG_DATAL);
    JSContext *cx = cf->cx; // context
    JSValue oo; // option object
    JSValue selobj; // select object or datalist object
    if(!sel->jslink) return;
    selobj = *((JSValue*)sel->jv);
    oo = instantiate(cx, selobj, 0, "HTMLOptionElement");
    connectTagObject(t, oo);
    set_property_string(cx, oo, "text", t->textval);
    set_property_string(cx, oo, "value", t->value);
    // have to established checked before we call the next function
    // we don't need the side effects, this is from html and we build as we go.
    set_property_bool(cx, oo, "selected$2", t->checked);
    set_property_bool(cx, oo, "defaultSelected", t->checked);
    if (t->checked && !is_dl && !sel->multiple)
        set_property_number(cx, selobj, "selectedIndex", t->lic);
    run_function_onearg_t((og ? og : sel), "option_from_html", t);
}

void establish_js_textnode(Tag *t)
{
	JSContext *cx = cf->cx;
	 JSValue tagobj = instantiate(cx, *((JSValue*)cf->winobj), 0, "Text");
	connectTagObject(t, tagobj);
}

void domLink(Tag *t, const char *classname,	/* instantiate this class */
		    const Tag * owntag,
// owner tag is form for input elements, table for sections or rows,
// row for cells, and above for unknown elements from innerHTML.
int extra) // bits: radio, window, document, unknown
{
    JSContext *cx = cf->cx;
    JSValue owner = JS_NULL;
    JSValue io = JS_UNDEFINED; // the input object
    int action = t->action;
    uchar isunknown = (extra&8);

    debugPrint(5, "domLink %s.%d",
       classname, extra);
    extra &= 6;

    if(owntag)
        owner = *((JSValue*)owntag->jv);
if(extra == 2)
        owner = *((JSValue*)cf->winobj);
if(extra == 4)
        owner = *((JSValue*)cf->docobj);

// Instantiate the object - could be a custom element.
    if(isunknown && !cf->xmlMode)
        io = instantiate_custom(cx, owner, classname);
    else
        io = instantiate(cx,
        *((JSValue*)cf->winobj), 0, classname);
    if(JS_IsUndefined(io)) return;

    if(t->action != TAG_DOCTYPE) {
        if(!stringEqual(t->nodeNameU, "CDATA") &&
        !stringEqual(t->nodeNameU, "COMMENT")) {
            char *js_node = cloneString(t->nodeName);
            if(!cf->xmlMode) {
                if((action >= TAG_SVG && action <= TAG_POLYGON) ||
                stringEqual(classname, "SVGStyleElement") ||
                stringEqual(classname, "SVGTitleElement")) {
                    caseShift(js_node, 'l');
                    if(stringEqual(js_node, "lineargradient"))
                        js_node[6] = 'G';
                } else {
                    caseShift(js_node, 'u');
                }
            }
            define_hidden_property_string(cx, io, "nodeName", js_node);
            define_hidden_property_string(cx, io, "tagName", js_node);
            nzFree(js_node);
        }
    }
    connectTagObject(t, io);
}

int directInvisible(Tag *t)
{
    JSContext *cx = t->f0->cx;
    JSValue style = get_property_object(cx, *((JSValue*)t->jv), "style");
    int n = -1; // not determined
    char *v = get_property_string(cx, style, "display");
    if(v && *v) {
        n = stringEqual(v, "none");
        nzFree(v);
        goto done;
    }
    v = get_property_string(cx, style, "visibility");
    if(v && *v) {
        n = stringEqual(v, "hidden");
        nzFree(v);
        goto done;
    }
done:
    JS_Release(style);
    return n;
}

// see if we have a shadow root
Tag *shadowRoot(const Tag *t)
{
    JSContext *cx = cf->cx;
    if(!cx || !t->jslink) return 0;
    JSValue sr = get_property_object(cx, *((JSValue*)t->jv), "eb$shadowRoot");
    if(JS_IsUndefined(sr)) return 0;
    Tag *t2 = tagFromObject(cx, sr);
    JS_Release(sr);
/* when a tag is created by javascript, and created in C, it is marked deleted.
It should not be displayed by default.
When that tag is linked into another tag above, the delete flag is cleared.
If the parent tag is displayed then this one should be to.
But the shadow root is never linked into the tree,
it never has a parent, and yet it should be displayed.
Clear the delete flag to turn it on. */
    if(t2) t2->deleted = false;
    return t2;
}

// Some primitives needed by css.c. These bounce through window.soj$
static const char soj[] = "soj$";
static void sofail(void) { debugPrint(3, "no style object"); }

int get_gcs_number(const char *name)
{
	JSContext * cx = cf->cx;
	int l = -1;
	JSValue g = *(JSValue*)cf->winobj, j;
	j = get_property_object(cx,  g, soj);
	if(JS_IsUndefined(j)) {
		sofail();
		return -1;
	}
		l = get_property_number(cx, j, name);
	JS_Release(j);
	return l;
}

void set_gcs_number(const char *name, int n)
{
	JSContext * cx = cf->cx;
	JSValue g = *(JSValue*)cf->winobj, j;
	j = get_property_object(cx,  g, soj);
	if(JS_IsUndefined(j)) {
		sofail();
		return;
	}
// this should not be enumerable
	JS_DefinePropertyValueStr(cx, j, name, JS_NewInt32(cx, n),
	JS_PROP_CONFIGURABLE|JS_PROP_WRITABLE);
	JS_Release(j);
}

void set_gcs_bool(const char *name, bool v)
{
	JSContext * cx = cf->cx;
	JSValue g = *(JSValue*)cf->winobj, j;
	j = get_property_object(cx,  g, soj);
	if(JS_IsUndefined(j)) {
		sofail();
		return;
	}
	set_property_bool(cx, j, name, v);
	JS_Release(j);
}

void set_gcs_string(const char *name, const char *s)
{
	JSContext * cx = cf->cx;
	JSValue g = *(JSValue*)cf->winobj, j;
	j = get_property_object(cx,  g, soj);
	if(JS_IsUndefined(j)) {
		sofail();
		return;
	}
	set_property_string(cx, j, name, s);
	JS_Release(j);
}

void jsClose(void)
{
    if(js_running) {
        JS_FreeContext(mwc);
// release the timer for pending jobs
        domSetsTimeout(0, "-", "~shutdown~", false);
// Clear out any orphan pending jobs, before shutdown.
// We were doing this during debugging but it seems like a bad idea.
//        my_ExecutePendingJobs(0, false);
        JS_FreeRuntime(jsrt);
    }
}

// This function disconects the children at a C level.
// It use to disassemble the entire subtree, and disconnect from js,
// but it should do neither.
void underKill(Tag *t)
{
    Tag *u;
    while((u = t->firstchild)) {
        u->parent = 0, t->firstchild = u->sibling, u->sibling = 0;
        u->deleted = true;// still connected to js, but do not render
        // sometimes this is called from htl-tags.c, from prerender().
        // We are about to decorate with js objects, but these tags
        // should not be decorated.
        if(!u->jslink) u->dead = true;
    }
}

// set the base url, stored in eb$base.
// This is per engine, because it should be readonly, for security reasons.
void set_basehref(const char *h)
{
	JSContext *cx = cf->cx;
	JSValue w = *(JSValue*)cf->winobj;
	JSValue d = *(JSValue*)cf->docobj;
	if (!h)
		h = emptyString;
	set_property_string(cx, w, "eb$base", h);
// This is special code for snapshot simulations.
// If the file jslocal is present, push base over to window.location,
// as though you were running that page.
	if (!access("jslocal", 4) && h[0] && cf == &cw->f0) {
		char *wpc; // webpage with secret code
		createFormattedString(&wpc, "Wp`Set@%s", h);
		set_property_string(cx, w, "location", wpc);
		set_property_string(cx, d, "location", wpc);
		free(wpc);
		nzFree(cf->fileName);
		cf->fileName = cloneString(h);
// need curl to be active even if it's a local snapshot - for cookies
		if (!curlActive) {
			eb_curl_global_init();
			cookiesFromJar();
			setupEdbrowseCache();
		}
	}
}

/*********************************************************************
If javascript sets the hash, we're suppose to jump to that location on the
screen, I think, but if the hash is part of the url,
and we jump to that location at the start,
edbrowse needs to set the hash.
We set it manually, through the back door,
so we don't triggger any side effects.
This is just a wrapper, calling its counterpart in js.
*********************************************************************/

void set_location_hash(const char *h)
{
	JSValue g;
	JSContext *cx;
	if(!(allowJS && cf->jslink))
		return; // js not running
	cx = cf->cx;
	g = *(JSValue*)cf->winobj;
	run_function_onearg(cx, g, "set_location_hash", JS_NewString(cx, h));
}

const char *jseng_version(void)
{
	return JS_GetVersion();
}
