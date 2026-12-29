/* There was a bug in the quick engine, which we ran into
by starting the runtime high up on the stack.
There was stuff on the stack because I was doing pay-to-play.
Don't do any javascript unless you need it.
Don't even set up the runtime environment.
So I'm browsing a window and decide I need it and start the run time
and that made things blow up later.
My work around was to start the run time all the time, from main,
when the stack was nearly empty. That works.
This bug has since been fixed.
This program tests for said bug.
Run jssov with or without the single argument push.
If we are confident it is fixed,
we can go back to the original design,
and only activate the quick engine if we need it.
We often don't, if you're doing local stuff, or running with js- */

#include <stdio.h>
#include <string.h>
#include <quickjs.h>

static JSRuntime *rt;
static JSContext *cx0;
static JSValue g0; // first global object

static void extraStack(void)
{
    char waste[400];
    rt = JS_NewRuntime();
}

int main(int argc, char **argv)
{
    JSValue val;
    const char *result;
    const char *first = "'hello world, the answer is ' + 6*7;";
    JSAtom a;

    if(argc > 1 && !strcmp(argv[1], "push"))
        extraStack();
    else
        rt = JS_NewRuntime();

    cx0 = JS_NewContext(rt);
    g0 = JS_GetGlobalObject(cx0);
    val = JS_Eval(cx0, first, strlen(first), "interactive", JS_EVAL_TYPE_GLOBAL);
    if(JS_IsException(val)) {
        puts("exception");
    } else {
        result = JS_ToCString(cx0, val);
        puts(result);
        JS_FreeCString(cx0, result);
    }
    JS_FreeValue(cx0, val);
    JS_FreeValue(cx0, g0);
    JS_FreeContext(cx0);
    JS_FreeRuntime(rt);
}
