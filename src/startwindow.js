// stringname=startWindowJS
/*********************************************************************
This file contains support javascript functions used by a browser.
They are easier to write here in javascript than in C using the js api.
And it is portable amongst all js engines.
This file is converted into a C string and compiled and run
at the start of each javascript window.
Please take advantage of this machinery and put functions here,
including prototypes and getter / setter support functions,
whenever it makes sense to do so.

edbrowse support functions and native methods often start with eb$,
hoping they will not accidentally collide with js functions in the wild.
Example: eb$newLocation, a native method that redirects this web page to another.

It would be nice to run this file stand-alone, outside of edbrowse,
even if the functionality is limited.
To this end, I create the window object if it isn't already there,
using the obvious window = this.
*********************************************************************/
if(!this.window) {
this.window = this;
this.document = {};
this.eb$ctx = 77;
// Stubs for native methods that are normally provided by edbrowse.
// Example: alert, which we can replace with print,
// or console.log, or anything present in the command line js interpreter.
if(!window.print) this.print = console.log;
this.alert = print;
this.cssAllowable = ()=>["marginTop"];
this.eb$nullfunction = function() { return null}
this.eb$voidfunction = function() { }
this.eb$truefunction = function() { return true}
this.eb$falsefunction = function() { return false}
this.cssAllowable = ()=>["xx"];
this.db$flags = eb$falsefunction;
this.eb$newLocation = function (s) { print("new location " + s)}
this.eb$parent = function() { return this}
this.eb$top = function() { return this}
this.natok = ()=>[];
this.eb$frameElement = function() { return this}
this.eb$getter_cd = ()=>null;
this.eb$getter_cw = ()=>null;
    this.win$close = function() { };
    this.eb$zonelist = () => null;
    this.querySelector0 = () => null;
    this.querySelectorAll = () => [];
    this.querySelector = () => null;
    this.resolveURL = (base, h) => h;
    this.eb$playAudio = ()=>null;
    this.eb$formSubmit = ()=>null;
    this.eb$formReset = ()=>null;
;(function() { const void_functions = ["addEventListener",
    "removeEventListener",
    "eb$hasFocus", "eb$write", "eb$writeln"];
for(let k of void_functions)
window[k] = eb$voidfunction; })();
this.my$win = function() { return window}
this.my$doc = function() { return document}
}

// the third party deminimization stuff is in mw$, the master window.
// Other stuff too, that can be shared.
// The window should just be there from C, but in case it isn't.
if(!window.mw$) {
// mw$.share = 0 means I made up that window out of thin air
    this.mw$ = {share:0, URL:{}};
    this.mw$.alert = this.mw$.alert3 = this.mw$.alert4 = print
    this.mw$.dispatchEvent = () => undefined;
    this.mw$.addEventListener = () => undefined;
    this.mw$.removeEventListener = () => undefined;
    this.mw$.xml = {};
    this.mw$.css = {};
    this.mw$.css.validList = ["marginTop"];
    this.mw$.getElementsByTagName = () => [];
    this.mw$.structuredClone = () => {};
    this.mw$.attr = {};
    this.mw$.setupClasses = () => {};
    this.mw$.collection = () => {};
    this.Window = function(){}
    this.CSSStyleDeclaration = function(){}
}

// Function to compile event handlers, has to come before use strict.
function handlerCompile(f, evname)
{
    // if called from C, we are compiling a timer function, and evname is null
    if(!evname) evname = "timer";
    let cf; // the compiled function
    try {
        cf = eval(`(function ${evname}(event){${f}})`);
    } catch(e) {
// Don't just use eb$truefunction; I want to put the text
// on function.body, for debugging, and that means I need my own function.
        cf = eval("(function(){return true;})");
        alert3(`handler syntax error <${f}>`);
    }
    cf.body = f;
    cf.toString = function() { return `function ${evname}(event) {\n${this.body}\n}`; }
    return cf;
}

"use strict";

Object.defineProperty(this, "odp", {value: Object.defineProperty});
/*
    We need some shorthand for this rather large file.
    Think of these as macros; they are deleted at the end so they don't persist.
    As such you can't use them in anything that runs after that point.
*/
// set a window property, unseen, unchanging
this.swp = function(k, v) { odp(window, k, {value:v})}
// visible (enumerable), but still protected
this.swpv = function(k, v) { odp(window, k, {value:v,enumerable:true})}
// unseen, but changeable
this.swpc = function(k, v) { odp(window, k, {value:v, writable:true, configurable:true})}
// visible and changeable, for the functions that pages replace
this.swpvc = function(k, v) { odp(window, k, {value:v, enumerable:true, writable:true, configurable:true})}

// establish the prototype for inheritance, then set dom$class
// this is called as each html element is built
// Letters mean set window member prototype
this.swpp = function(c, inherit) {
    if(inherit)
        odp(window[c], "prototype", {value:new inherit})
    odp(window[c].prototype, "dom$class", {value:c});
    odp(window[c].prototype, Symbol.toStringTag, {value:c});
}

// set document property, analogs of the set window property functions
this.sdp = function(k, v) { odp(document, k, {value:v})}
// set document property changeable
this.sdpc = function(k, v) { odp(document, k, {value:v, writable:true, configurable:true})}

/* Extremely useful even if non-standard hence the Eb$ prefix but use a named
    class as if people see it it really doesn't matter and makes the definition
    work better.

    Mostly based on the IterableWeakMap example from
    https://github.com/tc39/proposal-weakrefs with some reformatting.

    It needs to be in here so that the private properties end up as this
    window's versions of the objects.
*/
class Eb$IterableWeakMap {
    #weakMap = new WeakMap();
    #refSet = new Set();
    #finalizationGroup = new FinalizationRegistry(Eb$IterableWeakMap.#cleanup);

    static #cleanup({ set, ref }) {
        set.delete(ref);
    }

    constructor(iterable) {
        if (iterable)
            for (const [key, value] of iterable) this.set(key, value);
    }

    set(key, value) {
        const ref = new WeakRef(key);
        this.#weakMap.set(key, { value, ref });
        this.#refSet.add(ref);
        this.#finalizationGroup.register(key, {
            set: this.#refSet,
            ref
        }, ref);
    }

    get(key) {
        const entry = this.#weakMap.get(key);
        return entry && entry.value;
    }

    delete(key) {
        const entry = this.#weakMap.get(key);
        if (!entry) return false;
        this.#weakMap.delete(key);
        this.#refSet.delete(entry.ref);
        this.#finalizationGroup.unregister(entry.ref);
        return true;
    }

    has(key) {
        return this.#weakMap.has(key);
    }

    /* Use generators so that we don't end up holding a list of strong refs
        during iteration */

    *[Symbol.iterator]() {
        for (const ref of this.#refSet) {
            const key = ref.deref();
            if (!key) continue;
            const { value } = this.#weakMap.get(key);
            yield [key, value];
        }
    }

    entries() {
        return this[Symbol.iterator]();
    }

    *keys() {
        for (const [key, value] of this)  yield key;
    }

    *values() {
        for (const [key, value] of this)  yield value;
    }

    // This may not be accurate as we don't deref the keys
    get size() {
        return this.#refSet.size;
    }
}

this.sfts = (f, n) =>
    f.toString = () => `function ${f.name || n}() { [native code] }`;
// Set up classes and their methods to convert to strings correctly.
this.scts = function(c)
{
    // [Object c.name] as type in modern es6
    odp(c.prototype, Symbol.toStringTag, {value: c.name});

/*********************************************************************
In other browsers, native methods return a string with the function name
and a function body [native code].
function appendChild() { [native code] }
Gatekeepers look for that, so we should do the same.
I use a native method to get all keys, even those that are not enumerable.
I check to make sure it's a function, aand HasOwn Property,
so I'm not looking at a function in a prototype that is up the chain.
Next check for getter setter; I don't want to mess with that.
Just touching a getter throws everything off the tracks.
That's not the end of the story however.
I use eb$voidfunction as stub for a lot of instance methods,
especially those that are visual.
It is a function, and directly assigned to this prototype under a method name.
I can't be wrapping eb$voidfunction in different strings, over and over again.
So the last test asks whether the string contains [native code],
that is to say, it's already a native function.
*********************************************************************/
    const p = c.prototype;
    for(let f of natok(p)) {
        const desc = Object.getOwnPropertyDescriptor(p, f);
        if(!desc) continue; // not own property
        if(desc.get || desc.set) continue;
        if(typeof p[f] != "function") continue;
        if(p[f].toString().indexOf("[native code]") > 0) continue;
        // Sometimes if properties are assigned dynamically then the .name
        // property isn't defined
        sfts(p[f], f);
    }
    sfts(c);
}

this.swc = function (c, changeable = true)
{
   /* if we don't set the property then the class can be referenced from
        within this window but isn't a property of the window
    */
    odp(window, c.name, {value:c, writable:changeable, configurable:changeable});
    scts(c);
}
/* Modern version to establish a dom object. Second parameter allows us
to make it readonly, but I don't think we can ever do that.
I ran this through chrome and it came out true.
<body><p id=show>start</p> <script>
    HTMLHRElement = f = function() {  show.innerHTML = "my own hr";}
    show.innerHTML = (f == HTMLHRElement);
</script>
If we can replace a standard dom class, then I imagine we can replace anything! */
this.swdc = function (c, changeable=true)
{
    odp(c.prototype, "dom$class", {value: c.name});
    swc(c, changeable);
}

this.swde = function (cls, exp, changeable=true)
{
    odp(exp, "name", {value: cls});
    swdc(exp);
}

// * don't understand all the error codes and subcodes.
// stubs for now, to make some of the acid tests work
Error.prototype.NAMESPACE_ERR = 1; // test 25
Error.prototype.INVALID_NODE_TYPE_ERR = 2; // test 8
Error.prototype.HIERARCHY_REQUEST_ERR = 3; // test 11

// link functions in the shared window to this window
for(let f of ["UnsupportedError",
"alert3", "alert4",
"dumptree", "uptrace", "by_esn", "showscripts", "searchscripts",
"showframes", "snapshot", "aloop",
"set_location_hash", "NodeFilter", "tableReindex", "formReindex", "selectReindex",
"markAllCollections", "markUpwardCollections",
"mutFixup", "gebtn",
"isRooted", "spillup_id", "unlinkIds",
"checkDownward", "simpleHtmlEscape", "appendFragment",
"appendFragment$nm", "insertFragment", "insertFragment$nm", "checkUpward", "collection"])
    swp(f, mw$[f]);
// this was mw$.close, which does not exist, so window.close was undefined
swpvc("close", win$close);
for(let f of ["scroll", "scrollTo", "scrollBy", "scrollByLines", "scrollByPages"])
    swpvc(f, mw$.eb$voidfunction);
swpvc("blur", ()=>(document.activeElement = null))
swpvc("focus", ()=>(document.activeElement = document.body))
swpv("self", window)
this.print = ()=>  alert("javascript is trying to print this document")
this.stop = ()=>  alert("javascript is trying to stop the browse process")
swpc("structuredClone", mw$.structuredClone.bind(window))
swp("dom$class", "Window")
window.top = eb$top();
window.parent = window.eb$parent();
odp(window, "frameElement", {get: eb$frameElement,enumerable:true});

/* Our possibly live collections implementation, put here to allow use in
Node below. I could have put it just above Node but this makes the class relationships between the DOM components clearer.
*/
;( () => {
    const collection = Symbol("collection");

    class ListCollection
    {
        storage = [];

        /*
        - node - the node which owns this collection
        - cb - callback which takes owner as a parameter used to rebuild
          the collection.
        - filter - a callback used to check if we care about the changes
        */
        constructor(node, cb, filter = () => true)
        {
            this.owner = node;
            this.callback = cb;
            this.filter = filter;
            // We need to rebuild initially but only on first lookup
            this.markChanges();
        }

        // no one can have a ref to our backing storage
        clear() { this.storage = []; }
        includes(value) { return this.storage.includes(value); }
        markChanges(values)
        {
            // No values, assume changed
            if (!this.owner) return; // not live
            if (!values) {
                this.changed = true;
                return;
            }
            for (const v of values)
                if (this.filter(v)) {
                    this.changed = true;
                    break;
                }
        }

        // Possibly could be more efficient by not rebuilding from scratch
        handleChanges()
        {
            if (!(this.owner && this.changed)) return;
            /* I can't think of a case where the following logic could retrigger a
            rebuild, but I'll clear the flag early in case */
            this.changed = false;
            this.clear();
            this.push(...this.callback(this.owner));
        }

        item(i)
        {
            this.handleChanges();
            i = itemArgToIndex(i);
            // elements are truthy so this works
            return (i >= 0 && this.storage[i]) || null;
        }

        get length()
        {
            this.handleChanges();
            return this.storage.length;
        }

        /* Altering collections during iteration is not good practice but is
        mentioned in the spec. As such we need to make sure we handle changes
        including emptying the entire collection during the process.
        */
        *[Symbol.iterator]()
        {
            for (let i = 0; i < this.length; ++i) {
                const element = this.item(i);
                if (!element) break;
                yield element;
            }
        }

        insert(value, existing)
        {
            const idx = (existing) ? this.storage.indexOf(existing) : 0;
            if (idx < 0) return null;
            this.storage.splice(idx, 0, value);
            return value;
        }

        remove(value)
        {
            const idx = this.storage.indexOf(value);
            if (idx >= 0)
                this.storage.splice(idx, 1);
            return idx;
        }

        push(...args) { return this.storage.push(...args); }
        /* We need to handle changes during iteration so we can't just use the
        array methods */
        forEach(callback, thisarg)
        {
            let idx = 0;
            for (const e of this) callback.call(thisarg, e, idx++, this);
        }

        *entries()
        {
            let idx = 0;
            for (const e of this) yield [idx++, e];
        }

        *keys()
        {
            let idx = 0;
            for (const _ of this) yield idx++;
        }

        *values() { yield* this; }
    }

    class NamedCollection extends ListCollection
    {
        static names = ["id", "name"];
        static getters = [
            (e) => e.id,
            (e) => e.getAttribute("name")
        ];

        constructor(node, cb) { super(node, cb); }
        // Can't have a collision with existing properties because the names
        // get a prefix unconditionally added
        handleNames(set, ...args)
        {
            const getters = this.constructor.getters;
            const names = this.constructor.names;
            for (const arg of args) {
                if (!arg) continue; // anything we insert will be truthy
                for (let i = 0; i < names.length; ++i) {
                    const v = getters[i](arg);
                    if (typeof v === "string" && v) {
                        const prop = `${names[i]}$${v}`;
                        if (set) this.storage[prop] = arg;
                        else delete this.storage[prop];
                    }
                }
            }

            return args;
        }

        namedItem(n)
        {
            this.handleChanges();
            for (const name of this.constructor.names) {
                const v = this.storage[`${name}$${n}`];
                if (v) return v;
            }
            return null;
        }

        insert(value, existing)
        {
            return this.handleNames(true, super.insert(value, existing))[0];
        }

        remove(value) { return super.remove(this.handleNames(false, value)[0]); }

        push(...args) { return super.push(...this.handleNames(true, ...args)); }
    }

    // The actual classes we want
    class NodeList
    {
        static collection$type = ListCollection;
        static collection(obj) { return obj[collection]; }
        constructor(node, cb)
        {
            odp(this, collection, {
                value: new this.constructor.collection$type(node, cb)
            });
        }

        get length() { return this[collection].length; }

        item(i) { return this[collection].item(i); }

        *[Symbol.iterator]() { for (const v of this[collection]) yield v; }

        forEach(...args) { this[collection].forEach(...args); }

        static {
            for (const f of ['entries', 'keys', 'values']) {
                this.prototype[f] = function *()
                {
                    yield* this[collection][f](); 
                };
            }
        }
    }
    scts(NodeList);

    class HTMLCollection extends NodeList
    {
        static collection$type = NamedCollection;
        constructor(...args) { super(...args); }

        namedItem(i) { return this[collection].namedItem(i); }

        // Avoid confusing gatekeeping code with non-standard methods
        static {
            [
                'forEach',
                'entries',
                'keys',
                'values'
            ].forEach((f) => delete this.prototype[f]);
        }
    }
    scts(HTMLCollection);
    /* The other half of the HTMLCollection mechanism as promised. Note that we
    proxy the class here rather than a constructed object so we can proxy the
    constructor as well as everything else.

    I hope no one changes these but allow them to do so if they wish. */
    swpc("HTMLCollection", new Proxy(HTMLCollection, {
        construct(target, args, new_target)
        {
            // We want to return a proxied version of the created object for our magic getter
            return new Proxy(Reflect.construct(target, args, new_target), {
                /* Trap all get calls, if it's a string use namedItem if a number I assume
                an index so item. Check the instance first in all cases. */
                get(target, property, receiver)
                {
                    if (property in target || typeof property == "symbol") return Reflect.get(target, property, receiver);

                    let res;
                    /* Apparently numeric looking properties are actually passed
                    as strings so we have to check if the property converts to a
                    number in a way that round-trips */
                    const idx = Math.trunc(property); // automatically converts to number
                    if (!isNaN(idx) && idx >=0 && idx.toString() === property)
                        res = target.item(idx);
                    else
                        res = target.namedItem(property);

                    return res || undefined;
                },
            })
        }
    }));

    swpc("NodeList", new Proxy(NodeList, {
        construct(target, args, new_target)
        {
            return new Proxy(Reflect.construct(target, args, new_target), {
                get(target, property, receiver)
                {
                    if (property in target || typeof property == "symbol") return Reflect.get(target, property, receiver);
                    if (Number(property).toString() !== property) return;
                    let res = target.item(property);
                    return res || undefined;
                },
            })
        }
    }));
})();

class EventTarget
{
    // in a static initialisation block this is the constructor
    static {
        const tp = this.prototype;
        tp.addEventListener = mw$.addEventListener;
        tp.removeEventListener = mw$.removeEventListener;
        tp.dispatchEvent = mw$.dispatchEvent;
    }
}
swdc(EventTarget);

// Window constructor, passes the url back to edbrowse
// so it can open a new web page.
class Window extends EventTarget
{
    constructor() {
        super();
        let newloc = "";
        let winname = "";
        if(arguments.length > 0) newloc = arguments[0];
        if(arguments.length > 1) winname = arguments[1];
        // I only do something if opening a new web page.
        // If it's just a blank window, I don't know what to do with that.
        if(newloc.length)
            eb$newLocation('p' + eb$ctx + newloc+ '\n' + winname);
        this.opener = window;
    }
}
swdc(Window);

// window.open is the same as new window, just pass the args through
window.open = function(a, b) { return     new Window(a, b); }

/*********************************************************************
window is and must remain the global object.
Plenty of sites set window.foo = something, then refer to foo.
Conversely, plenty of sites set bar = something, then refer to window.bar.
There is no compromise on this matter.
At the same time, window has to be an instance of Window,
has to be an instance of EventTarget.
This line accomplishes that, and so far I haven't seen any side effects.
I hope I never do, because there is no other way.
*********************************************************************/

Object.setPrototypeOf(window, Window.prototype);
window.toString = ()=>"[object Window]";

// pages can replace the global querySelectorAll, so keep our own
swp("eb$qsa", querySelectorAll);

class Node extends EventTarget
{
    constructor()
    {
        super();
        // childNodes should be readonly; it is a live node list.
        Object.defineProperty(this, "childNodes", {value: new NodeList})
        Object.defineProperty(this, "parentNode", {value: null, writable: true, configurable:true})
    }

    /* Set innerHTML, and then read it back; it's not an exact copy.
    If I don't close <li>, when it comes back out, there is a closing </li> tag.
    The html syntax is cleaned up.
    And whitespace between tag attributes is compressed.
    Also, every attribute value is quoted, with double quotes,
    even if I didn't quote it, or if I used single quotes.
    One way I could approach this, from the edbrowse side, only requires
    a few lines of code. It's sweet, but creats more problems than it solves.
    Mostly because I don't preserve whitespace between tags. */
    get innerHTML() {
        // textarea is special
        if(this.dom$class == "HTMLTextAreaElement") {
            return simpleHtmlEscape(this.inner$HTML);
        }
        /*
        const div = document.createElement('div')
        div.innerHTML = this.inner$HTML;
        let o = div.outerHTML;
        // strip off <div> and </div>
        const l = o.length;
        return o.substr(5, l-11);
        */
        return this.inner$HTML;
    }
    set innerHTML(h)
    {
        if(!h) h = "";
        // textarea.innerHTML is special.
        if(this.dom$class == "HTMLTextAreaElement") {
            this.value = h;
            return;
        }

        this.inner$HTML = h;
        if(/\0/.test(h)) {
            alert3("null changed to space in innerHTML");
            h = h.replace(/\0/g, ' ');
        }

        // Put some tags around the html so we can parse it.
        h = `<body>${h}</body>`;
        // Have to make a copy of the old nodes, the ones that are
        // going to be displaced, for the mutation observers. Ugh!
        let c1 = this.childNodes, c2 = [];
        if(!c1) return; // should never happen
        for(let i = 0; i < c1.length; ++i)
            c2[i] = c1[i], c2[i].parentNode = null;

        collection(c1).clear();
        // native function to parse the new html
        set_innerHTML(this, h);
        // Change live arrays, like getElementsByTagName,
        // that might now contain these nodes.
        markUpwardCollections(this);

        // Why would I call runScripts on the new nodes? Scripts created
        // by innerHTML do not run. Well, that function also resets ownerDocument,
        // and we might need to do that if one frame inserts,
        // via innerHTML, nodes into another frame.
        // Very rare, but it's possible.
        checkDownward(this);

        // c2 is the old nodes, for the observers.
        // Avoid a special case in mutFixup for NodeList
        mutFixup(this, 0, Array.from(c1), c2);
    }

    static {
        const tp = this.prototype;
        tp.inner$HTML = "";
        tp.getElementsByTagName = mw$.getElementsByTagName;
        tp.getElementsByClassName = mw$.getElementsByClassName;
        tp.querySelector = querySelector
// values for nodeType
        tp.ELEMENT_NODE = 1
        tp.TEXT_NODE = 3
        tp.CDATA_SECTION_NODE = 4
        tp.COMMENT_NODE = 8
        tp.DOCUMENT_NODE = 9
        tp.DOCUMENT_TYPE_NODE = 10
        tp.DOCUMENT_FRAGMENT_NODE = 11
// default tabIndex is 0 but running js can override this.
        tp.tabIndex = 0
// These are for the function compareDocumentPosition.
        tp.DOCUMENT_POSITION_DISCONNECTED =1;
        tp.DOCUMENT_POSITION_PRECEDING =2;
        tp.DOCUMENT_POSITION_FOLLOWING =4;
        tp.DOCUMENT_POSITION_CONTAINS =8;
        tp.DOCUMENT_POSITION_CONTAINED_BY =16;
// visual
        tp.clientHeight = 16;
        tp.clientWidth = 120;
        tp.scrollHeight = 16;
        tp.scrollWidth = 120;
        tp.scrollTop = 0;
        tp.scrollLeft = 0;
        tp.offsetHeight = 16;
        tp.offsetWidth = 120;
        tp.dir = "auto";
    }

    focus() { document.activeElement=this; }
    blur() { document.activeElement=null; }
    getBoundingClientRect() {
        return {
        top: 0, bottom: 0, left: 0, right: 0,
        x: 0, y: 0,
        width: 0, height: 0
        }
    }

    querySelectorAll(c, s)
    {
        const nl = new NodeList;
        collection(nl).push(...eb$qsa.call(this, c, s));
        return nl;
    }

    // basic append, without C side effects.
    // This is called from C as we build the tree from html.
    // Thus building the tree is already happening in C;
    // it shouldn't happen twice.
    // Note that it has to call mutFixup, since mutation observers
    // can run even as the html tree is being built.  Ugh!
    appendChild1(c)
    {
        collection(this.childNodes).push(c);
        c.parentNode = this;
        mutFixup(this, 0, c, null);
    }

    appendChild2(c)
    {
        collection(this.childNodes).push(c);
        c.parentNode = this;
        domLinkage('a', this, "", c); // C linkage
    }

    // like appendChild1 but without the mutations.
    // Called from within innerHTML.
    appendChild3(c)
    {
        collection(this.childNodes).push(c);
        c.parentNode = this;
    }

    contains(n)
    {
        if (!n) return false;
        if (n === this) return true;
        for (let p = n; p && !p.is$frame; p = p.parentNode)
            if (p === this) return true;
        return false;
    }

    get dataset()
    {
        if (!this.dataset$2) odp(this, "dataset$2", {value: {}});
            return this.dataset$2;
    }

    hasChildNodes()
    {
        return (this.childNodes && this.childNodes.length);
    }

    /*********************************************************************
    Before adding the element, appendChild makes another check;
    if the child is already linked into the tree, then we have to unlink it first,
    before we put it somewhere else.
    This is a call to removeChild, also native, which unlinks in js,
    and passses the remove side effect back to edbrowse.
    The same reasoning holds for insertBefore.
    These functions also check for a hierarchy cycle using isabove().
    If such would appear, isabove throws an error.
    So let's start with the helper function isabove.
    *********************************************************************/

    static isabove(a, b)
    {
        let j = 0;
        while(b) {
            if(b === a) {
                let e = new Error;
                e.code = e.HIERARCHY_REQUEST_ERR;
                throw e;
            }
            if(++j == 1000) {
                alert3("isabove loop");
                break;
            }
            b = b.parentNode;
        }
    }

    appendChild(c)
    {
        if(!c) return null;
        if(c.nodeType == 11) return appendFragment(this, c);
        Node.isabove(c, this);
        if(c.parentNode) c.parentNode.removeChild(c);
        this.appendChild2(c);
        // a text node won't change the structure of the form, or the html collection
        if(c.nodeType != 3) {
            checkUpward(this);
            checkDownward(c);
        } else if(this.nodeName == "STYLE") {
            // call checkUpward only to rebuild the styleSheets.
            // This is overkill, since that function does a lot more,
            // but this is a very rare pathway.
            checkUpward(this);
        }
        // a text node can have an observer - for CharacterData
        mutFixup(this, 0, c, null);
        return c;
    }

    appendChild$nm(c)
    {
        if(!c) return null;
        if(c.nodeType == 11) return appendFragment$nm(this, c);
        Node.isabove(c, this);
        if(c.parentNode) c.parentNode.removeChild$nm(c);
        this.appendChild2(c);
        if(c.nodeType != 3)
            checkDownward(c);
        return c;
    }

    // this is an internal function, and it doesn't watch for fragment
    prepend$child(c)
    {
        let v;
        Node.isabove(c, this);
        if(this.childNodes.length) v = this.insertBefore(c, this.childNodes[0]);
        else v = this.appendChild(c);
        return v;
    }

    prepend$child$nm(c)
    {

        let v;
        Node.isabove(c, this);
        if(this.childNodes.length) v = this.insertBefore$nm(c, this.childNodes[0]);
        else v = this.appendChild$nm(c);
        return v;
    }

    insertBefore(c, t)
    {
        if(!c) return null;
        if(!t) return this.appendChild(c);
        Node.isabove(c, this);
        if(c.nodeType == 11) return insertFragment(this, c, t);
        if(c.parentNode) c.parentNode.removeChild(c);
        collection(this.childNodes).insert(c, t);
        c.parentNode = this;
        domLinkage('b', this, "", c, t); // update the tree in C
        if (c.nodeType != 3) {
            checkUpward(this);
            checkDownward(c);
        } else if(this.nodeName == "STYLE") checkUpward(this);
        mutFixup(this, 0, c, null);
        return c;
    }

    insertBefore$nm(c, t)
    {
        if(!c) return null;
        if(!t) return this.appendChild$nm(c);
        Node.isabove(c, this);
        if (c.nodeType == 11) return insertFragment$nm(this, c, t);
        if (c.parentNode) c.parentNode.removeChild$nm(c);
        collection(this.childNodes).insert(c, t);
        c.parentNode = this;
        domLinkage('b', this, "", c, t); // update the tree in C
        if (c.nodeType != 3)
            checkDownward(c);
        return c;
    }

    removeChild(c)
    {
        if (!c) return null;
        const w = isRooted(c);
        const mark = collection(this.childNodes).remove(c);
        c.parentNode = null;
        domLinkage('r', this, "", c);
        if (c.nodeType != 3) {
            unlinkIds(w, c);
            checkUpward(this);
        } else if(this.nodeName == "STYLE") checkUpward(this);
        // passing an integer as third argument is a special case, only from here.
        mutFixup(this, 0, mark, c);
        return c;
    }

    // like the above but with no mutation records
    removeChild$nm(c)
    {
        if(!c) return null;
        const w = isRooted(c);
        collection(this.childNodes).remove(c);
        c.parentNode = null;
        domLinkage('r', this, "", c);
        if (c.nodeType != 3) {
            unlinkIds(w, c);
        }
        return c;
    }

    get firstChild()
    {
        return (
            this.childNodes && this.childNodes.length
        ) ? this.childNodes[0] : null;
    }
    get lastChild()
    {
        return (
            this.childNodes && this.childNodes.length
        ) ? this.childNodes[this.childNodes.length-1] : null;
    }

    getClientRects() { return []; }

    static getSibling(obj,direction)
    {
        const pn = obj.parentNode;
        if (!pn) return null;
        let j, l = pn.childNodes.length;
        for (j=0; j<l; ++j)
            if (pn.childNodes[j] == obj) break;
        if (j == l) {
            // child not found under parent, error
            return null;
        }
        switch (direction) {
            case "previous":
                return (j > 0 ? pn.childNodes[j-1] : null);
            case "next":
                return (j < l-1 ? pn.childNodes[j+1] : null);
            default:
                // the function should always have been called with either 'previous' or 'next' specified
            return null;
        }
    }

    get nextSibling() { return Node.getSibling(this,"next"); }
    get previousSibling() { return Node.getSibling(this,"previous"); }

    get parentElement()
    {

        return (
            this.parentNode && this.parentNode.nodeType == 1
        ) ? this.parentNode : null;
    }

    cloneNode(deep) { return mw$.cloneNodeHelper(this,deep, 0); }

    isSameNode(z) { return this === z; }

// Same type, name, value, attributes in any order, and equal children.
    isEqualNode(z)
    {
        if(!z || typeof z != "object") return false;
        if(this === z) return true;
        if(this.nodeType != z.nodeType || this.nodeName != z.nodeName) return false;
        if(this.nodeType == 1) {
            const a1 = this.attributes, a2 = z.attributes;
            const l1 = a1 ? a1.length : 0, l2 = a2 ? a2.length : 0;
            if(l1 != l2) return false;
            for(let i = 0; i < l1; ++i) {
                const name = a1[i].name;
                if(!z.hasAttribute(name) || z.getAttribute(name) !== a1[i].value) return false;
            }
        } else if(this.nodeType == 10) {
            if(this.name != z.name || this.publicId != z.publicId || this.systemId != z.systemId) return false;
        } else if(this.nodeType != 9 && this.nodeType != 11) {
            if(this.nodeValue !== z.nodeValue) return false;
        }
        const c1 = this.childNodes, c2 = z.childNodes;
        const n1 = c1 ? c1.length : 0, n2 = c2 ? c2.length : 0;
        if(n1 != n2) return false;
        for(let i = 0; i < n1; ++i)
            if(!c1[i].isEqualNode(c2[i])) return false;
        return true;
    }

// Static function to find the common ancestor of two nodes.
    static commonAncestor(y, z, result)
    {
        // check the easy case first, the same node
        if(y == z) { result.root = y, result.i = 0, result.j = 0; return; }
        let py = [], pz = []; // paths to root
        let t, s = new Set;
        for(t = y; t; t = t.parentNode) {
            py.push(t);
            // sometimes we start with a text node; we have to be able to go up
            if(t.nodeType != 1 && t.nodeType != 3 && t.nodeType != 8) break;
            if(t.is$frame) break;
        }
        for(t = z; t; t = t.parentNode) {
            pz.push(t);
            // hash access of the set keeps this algorithm from going quadratic
            s.add(t);
            if(t.nodeType != 1 && t.nodeType != 3 && t.nodeType != 8) break;
            if(t.is$frame) break;
        }
        let root = null, i, j;
        for(i = 0; i < py.length; ++i)
            if(s.has(py[i])) { root = py[i]; break; }
        result.root = root;
        if(!root) return;
        for(j = 0; j < pz.length; ++j)
            if(pz[j] == root) break;
        result.i = i, result.j = j, result.py = py, result.pz = pz;
    }

    compareDocumentPosition(z)
    {
        if(!z || z.nodeType != 1) return 0;
        let y = this, result = {};
        if(y === z) return 0;
        Node.commonAncestor(y, z, result);
        if(!result.root) return this.DOCUMENT_POSITION_DISCONNECTED;
        const i = result.i, j = result.j;
        if(!i) return this.DOCUMENT_POSITION_FOLLOWING | this.DOCUMENT_POSITION_CONTAINED_BY;
        if(!j) return this.DOCUMENT_POSITION_PRECEDING | this.DOCUMENT_POSITION_CONTAINS;
        y = result.py[i-1], z =result. pz[j-1];
        for(let t = y.nextSibling; t; t = t.nextSibling)
            if(t == z) return this.DOCUMENT_POSITION_FOLLOWING;
        for(let t = y.previousSibling; t; t = t.previousSibling)
            if(t == z) return this.DOCUMENT_POSITION_PRECEDING;
        // wow we should never be here. Don't know what to return.
        return 0;
    }

getRootNode(o)
{
    let composed = false;
    if(typeof o == "object" && o.composed) composed = true;
    let t = this, t1 = this;
    while(t) {
        t1 = t;
        if(t.nodeName == "#document") return t;
        if(t.nodeName == "SHADOWROOT") {
            if(!composed) return t;
            t = t.eb$shadowNode;
            continue;
        }
        t = t.parentNode;
    }
    return t1;
}

// Is this node in the document, even by way of a shadow root?
// Turnstile removes its widget if the wrapper is not connected.
get isConnected()
{
    return this.getRootNode({composed:true}).nodeName == "#document";
}

}
swdc(Node);

this.eb$push$attributes = false;
this.        standard_events = ["onload", "onunload", "onclick", "onchange", "oninput",
            "onsubmit", "onreset", "onmessage"];
// there are lots more events, onmouseout etc, that we don't responnd to,
// should we watch for them anyways?
this.standard_event_classes = ["Element", "Document"];
this.standard_hashchange_classes = ["HTMLBodyElement", "SVGElement"];

// helper function to derive an index from an item argument.
// Return -1 if a valid index cannot be derived.
// However, by testing, all sorts of nonsense arguments revert to 0.
// second argument is limit on i, and it is optional.
function itemArgToIndex(i, limit)
{
    if(i === "0") i = 0;
    if(typeof i == "string" && /^[1-9][0-9]*$/.test(i)) i = parseInt(i, 10);
    if(typeof i != "number") i = 0;
    i = Math.trunc(i);
    if(i < 0) return -1;
    if(typeof limit == "number" && i >= limit) return -1;
    return i;
}

/*********************************************************************
Is a name reserved by a class? Would it be wrong to displace this name?
This comes up in NamedNodeMap, CSSStyleDeclaration, and probably other classes.
If a css rule says body { 3:hello; } we don't want to set style[3] = "hello",
because 3 is reserved for the indexing system.
style[3] should be the fourth property that we sete.
If we want to setAttribute("3", "hello"), which uses NamedNodeMap underneath,
we don't want to set map[3] = "hello". It too needs the indexing system.
So integers are never allowed, but neither are the names of instance methods.
body { set-property: hello; }
If we follow that rule and displace the setProperty
style instance method it would be a bad day.
This routine checks for these things.
c is class and n is name.
*********************************************************************/
function nameReservedByClass(c, n)
{
    if(c.prototype.hasOwnProperty(n)) return true;
// "023" is not reserved, and can be used as a link; "23" is reserved.
// See the 023 test in getelem.html
    if(/^[1-9][0-9]*$/.test(n)) return true;
    if(n === "0") return true;
// length isn't on the property, it's on the actual object, but always
// seems to be reserved.
    if(n === "length") return true;
    return false;
}

/*********************************************************************
DOMTokenList, the class behind element.classList.
It is not a snapshot. Every method rereads the class attribute, and
every change is written back through setAttribute, so the collections
are marked out of date and the observers fire, just as they did when
classList was an array with a few methods bolted onto it.
The tokens are also mirrored onto 0, 1, 2 ... as own properties, so
list[0] and Object.keys(list) and [...list] work without a proxy.
All this works for insstance methods, but not for direct index.
Thus setAttribute of class and removeAttribute of class
call mirror$2(), so that direct indexing works,
even if we don't go through an instance method.
*********************************************************************/

class DOMTokenList
{
// attr is a parameter so relList or sandbox could share this class later
    constructor(node, attr = "class")
    {
        odp(this, "node$2", {value: node});
        odp(this, "attr$2", {value: attr});
        odp(this, "count$2", {value: 0, writable: true});
        this.mirror$2(this.tokens$2());
    }

// an ordered set, no empty strings and no duplicates
    static parse$2(v)
    {
        const a = [];
        if(v == null) return a;
        for(const t of (v + "").split(/\s+/))
            if(t && !a.includes(t)) a.push(t);
        return a;
    }

    static check$2(t)
    {
        if(t === undefined || t === "")
            throw new DOMException("the token must not be empty",
            "SyntaxError");
        t += "";
        if(/\s/.test(t))
            throw new DOMException("the token " + t + " contains whitespace",
            "InvalidCharacterError");
        return t;
    }

    tokens$2()
    {
        return DOMTokenList.parse$2(this.node$2.getAttribute(this.attr$2));
    }

// keep 0, 1, 2 ... in step with the tokens
    mirror$2(a)
    {
        for(let i = a.length; i < this.count$2; ++i) delete this[i];
        for(let i = 0; i < a.length; ++i)
            odp(this, i, {value: a[i], enumerable: true, configurable: true, writable: true});
        this.count$2 = a.length;
        return a;
    }

    flush$2(a)
    {
        // setAttribute calls mirror$2, we don't have to do it here
        this.node$2.setAttribute(this.attr$2, a.join(' '));
    }

    get length() { return this.count$2; }
    get value() {
        // acts like className
        const v =  this.node$2.getAttribute(this.attr$2);
        return v === null ? "" : v;
    }
    set value(v)
    {
        this.node$2.setAttribute(this.attr$2, v);
    }
    toString() { return this.value; }

    item(i)
    {
        i = itemArgToIndex(i, this.count$2);
        return i >= 0 ? this[i] : null;
    }

    contains(t) { return this.tokens$2().includes(t + ""); }

    add(...args)
    {
        const a = this.tokens$2();
        for(const t0 of args) {
            const t = DOMTokenList.check$2(t0);
            if(!a.includes(t)) a.push(t);
        }
        this.flush$2(a);
    }

    remove(...args)
    {
        const a = this.tokens$2();
        for(const t0 of args) {
            const j = a.indexOf(DOMTokenList.check$2(t0));
            if(j >= 0) a.splice(j, 1);
        }
        this.flush$2(a);
    }

    replace(o, n)
    {
        o = DOMTokenList.check$2(o);
        n = DOMTokenList.check$2(n);
        const a = this.tokens$2();
        const j = a.indexOf(o);
        if(j < 0) return false;
        if(o != n && a.includes(n)) a.splice(j, 1); else a[j] = n;
        this.flush$2(a);
        return true;
    }

    toggle(t, force)
    {
        t = DOMTokenList.check$2(t);
        const has = this.tokens$2().includes(t);
        if(arguments.length > 1) {
            if(force && !has) this.add(t);
            if(!force && has) this.remove(t);
            return !!force;
        }
        if(has) { this.remove(t); return false; }
        this.add(t);
        return true;
    }

// class has no supported tokens, and chrome throws rather than say false
    supports(t) { throw new TypeError(this.attr$2 + " has no supported tokens"); }

    forEach(cb, thisarg)
    {
        for(let i = 0; i < this.count$2; ++i) cb.call(thisarg, this[i], i, this);
    }

    *keys() { for(let i = 0; i < this.count$2; ++i) yield i; }
    *values() { yield* this.tokens$2(); }
    *entries()
    {
        const a = this.tokens$2();
        for(let i = 0; i < a.length; ++i) yield [i, a[i]];
    }
    [Symbol.iterator]() { return this.values(); }
}
swdc(DOMTokenList);

class Attr
{
    constructor()
    {
        this.ownerDocument = document; this.name = "";
    }
    isId() { return this.name === "id"; }
// This is not use by cloneNode - that calls setAttribute to copy the Attrs.
    cloneNode()
    {
        let w = window;
        // if part of an html element, use its context
        if(this.ownerDocument && this.ownerDocument.defaultView)
            w = this.ownerDocument.defaultView;
        const a = new w.Attr;
        a.name = this.name, a.value = this.value;
        return a
    }
}
swdc(Attr);

class NamedNodeMap
{
    constructor() { this.length = 0; }

// Chrome says NamedNodeMap is iterable. I wrote this
// based on other code I saw and it works, but I don't understand it.
    *[Symbol.iterator]() {
        for(let i = 0; i < this.length; ++i)
            yield this[i];
    }

    item(i)
    {
        i = itemArgToIndex(i, this.length);
        return i >= 0 ? this[i] : null;
    }

    getNamedItem(n)
    {
        if(typeof n != "string") n = n.toString();
        if(!nameReservedByClass(NamedNodeMap, n)) {
            return this[n] ? this[n] : null;
        }
        // a reserved word, like length; have to search
        for(let i = 0; i < this.length; ++i)
            if(this[i].name == n) return this[i];
        return null;
    }

    setNamedItem(a)
    {
        const n = a.name;
        const r = nameReservedByClass(NamedNodeMap, n);
        if(a.value === undefined) a.value = "undefined";
        if(a.value === null) a.value = "null";
        // force a conversion to string, even for 7 or true,
        // that may not have a toString method
        a.value += "";
        // have to replace with this attr, which means we have to know
        // the index, which means we have to search no matter what.
        for(let i = 0; i < this.length; ++i)
            if(this[i].name == n) {
                const v = this[i];
                this[i] = a;
                if(!r) this[n] = a;
                return v;
            }
        // not found
        this[this.length] = a;
        if(!r) this[n] = a;
        ++this.length;
        return null;
    }

    removeNamedItem(n)
    {
        let found = false;
        let v = null;
        if(typeof n != "string") n = n.toString();
        for(let i = 0; i < this.length; ++i) {
            if(this[i].name == n)
                found = true, v = this[i];
            if(found && i < this.length - 1) this[i] = this[i+1];
        }
        if(!found) {
            // spec says to throw a not found exception here
            return null;
        }
        delete this[--this.length];
        if(!nameReservedByClass(NamedNodeMap, n)) delete this[n];
        return v;
    }

        // NS versions of the last three functions are not yet implemented.
}
swdc(NamedNodeMap);

class Element extends Node
{
    constructor() { super(); }

// attributes are on demand
    get attributes() {
        if(!this.attributes$2)
            odp(this, "attributes$2", {value:new NamedNodeMap});
        return this.attributes$2;
    }

/* Some helper functions for the attribute system, which lives in the
Element class. As far as I can tell, anything can be an attribute name,
as long as it doesn't have whitespace. */
    static attrNameValid(n)
    {
        // take care of null, undefined, and ""
        if(!n && n !== 0) {
            alert3("null attribute name");
            return false;
        }
        if(typeof n != "string") n = n.toString();
        for(let i = 0; i < n.length; ++i) {
            let c = n.charCodeAt(i);
            if(c == 61) { // =
                alert3("= in attribute name");
                return false;
            }
            if(c > 32 && c <= 127) continue;
            // yes, nonbreakspace is considered whitespace
            if(c == 9 || c == 10 || c == 12 || c == 13 || c == 32 || c == 160) {
                alert3("spaces in attribute name");
                return false;
            }
        }
        return true;
    }

    static attrNameImplicit(o, name)
    {
        return name === "elements" && o.dom$class == "HTMLFormElement" ||
        name === "rows" && (o.dom$class == "HTMLTableElement" || o.dom$class == "HTMLTableSectionElement") ||
        name === "tBodies" && o.dom$class == "HTMLTableElement" ||
        (name === "cells" || name === "rowIndex" || name === "sectionRowIndex") && o.dom$class == "HTMLTableRowElement" ||
        name === "className" ||
        name === "htmlFor" && o.dom$class == "HTMLLabelElement" ||
        name === "httpEquiv" && o.dom$class == "HTMLMetaElement" ||
        name === "options" && o.dom$class == "HTMLSelectElement" ||
        name === "selectedOptions" && o.dom$class == "HTMLSelectElement";
    }

/* Here are some helper functions to manage spillup and spilldown.
Spill up means we set the property and it sets the attribute.
This has to be done by setters, it is not done here.
Spilldown means we set the attribute and it spills down to the property.
This has to be done by setAttribute - and sometimes additional processing
is involved. Example: script.setAttribute("src", "file.html")
is resolved against the base url as it spills down to the property.
getAttribute still returns "file.html".
If there is both spillup and spilldown, it is done by a getter and setter,
holding the property foo in foo$2.
You'll see this in the id property below. */

    static spilldown(t, name)
    {
        const dc = t.dom$class;
        return name == "value" && (dc == "HTMLInputElement" || dc == "HTMLTextAreaElement" || dc == "HTMLButtonElement");
    }

    static spilldownResolve(t, name)
    {
        if(!t.nodeName) return false;
        const nn = t.nodeName.toLowerCase();
        return name == "action" && nn == "form" ||
        name == "data" && (nn == "object") ||
        name == "src" && (nn == "img" || nn == "script" || nn == "audio" || nn == "video") ||
        name == "href" && (nn == "link" || nn == "base");
    }

    static spilldownResolveURL(t, name)
    {
        if(!t.nodeName) return false;
        const nn = t.nodeName.toLowerCase();
        return name == "src" && (nn == "frame" || nn == "iframe") ||
        name == "cite" && (nn == "q" || nn == "blockquote") ||
        name == "href" && (nn == "a" || nn == "area");
    }

    static spilldownBool(t, name)
    {
        if(!t.nodeName) return false;
        const nn = t.nodeName.toLowerCase();
        return name == "ariahidden" ||
        name == "selected" && nn == "option" ||
        name == "checked" && nn == "input";
    }

/* Attributes that compile a string as part of spilldown.
Use standard_event_classes, which is also used to create getters and setters
for the on-events. That way we are consistent.
edbrowse might be more general, and more permissive than other browsers.
We set up for HR.onsubmit, for example; other browsers might not. */

// get rid of the window[c] test when you can
    static spilldownCompile(t, name)
    {
        for(const c of standard_event_classes)
            if(window[c] && t instanceof window[c]) {
                for(const evname of standard_events)
                    if(evname == name) return true;
            }
        for(let c of standard_hashchange_classes)
            if(window[c] && t instanceof window[c]) {
                if("onhashchange" == name) return true;
            }
        return false;
    }

// And now, the zoo of attribute methods.

    getAttribute(name)
        {
        if(!(this.eb$xml || this instanceof SVGElement))
            name = name.toLowerCase();
        if(!this.attributes$2) return null;
        let a = this.attributes.getNamedItem(name);
        // value should be stringified when it went into the setAttribute system
        return a ? a.value : null;
    }

    hasAttribute(name) { return this.getAttribute(name) !== null; }

    // returns true if the attribute is there afterwards
    toggleAttribute(name, force)
    {
        if(this.hasAttribute(name)) {
            if(force === true) return true;
            this.removeAttribute(name);
            return false;
        }
        if(force === false) return false;
        this.setAttribute(name, "");
        return true;
    }

    getAttributeNames()
    {
        const a = [];
        if(!this.attributes$2) return a;
        for(let l = 0; l < this.attributes$2.length; ++l)
            a.push(this.attributes$2[l].name);
        return a;
    }

    getAttributeNS(space, name)
    {
        if(space && !name.match(/:/)) name = space + ":" + name;
        return this.getAttribute(name);
    }

    hasAttributeNS(space, name) { return this.getAttributeNS(space, name) !== null;}

    setAttribute(name, v)
    {
        if(!Element.attrNameValid(name)) return;
        if(!(this.eb$xml || this instanceof SVGElement)) name = name.toLowerCase();
        // special code for style
        if(name == "style" && this.style && this.style.dom$class == "CSSStyleDeclaration")
            this.style.cssText = v;
        if(Element.attrNameImplicit(this, name)) return;
        const a = new Attr;
        a.name = name, a.value = v;
        a.ownerDocument = this.ownerDocument;
        let old = this.attributes.setNamedItem(a);
        if(old) old = old.value;
        if(name.substr(0,5) == "data-")
            this.dataset[dataCamel(name)] = v;
        // side effects of id, name, class
        // no need for collection side effects if parsing - we will be marking
        // all collections as out of date after the parse is finished.
        if(!eb$push$attributes) {
            if(name == "id" || name == "class" || name == "name")
                markUpwardCollections(this);
            if(name == "name" &&
            this.form && this.form.dom$class == "HTMLFormElement")
                formReindex(this.form);
        }
        if(name === "id") {
            const w = isRooted(this);
            if(w) {
                spillup_id(w, this, old, false);
                spillup_id(w, this, v, true);
            }
        }
        if(name === "class" && this.classList$2)
            this.classList.mirror$2(this.classList.tokens$2());
        // names that spill down into the actual property
        if(Element.spilldown(this, name)) this[name] = v;
            // href$2 is not enumerable. cloneNode still works because it finds
            // href in the attributes and copies it there,
            // whence spilldown puts href$2 in node2.
        // resulveURL can handle eb$base undefined
        if(Element.spilldownResolve(this, name))
            Object.defineProperty(this, "href$2", {value:resolveURL(window.eb$base, v),configurable:true,writable:true})
        if(Element.spilldownResolveURL(this, name))
            Object.defineProperty(this, "href$2", {value:new URL(resolveURL(window.eb$base, v)),configurable:true,writable:true})
        if(Element.spilldownBool(this, name)) {
            // This one is required by acid test 43.
            if(name == "checked" && v == "checked")
                this.defaultChecked = true;
            else
                this[name] = true;
        }
        if(Element.spilldownCompile(this, name)) {
            const name2 = name + "$2";
            if (db$flags(1))
                alert3(`${(this[name2] ? "clobber": "create")} ${(this.nodeName ? this.nodeName : this.dom$class)}.${name}`);
            if(typeof v === "string") v = handlerCompile(v, name);
            if(typeof v === "function") {
                Object.defineProperty(this, name2, {
                    value: v, writable: true, configurable: true});
            } else delete this[name2];
        }
        if(this.nodeName == "DETAILS" && name == "open") {
// This is like a radio button; it closes the others.
            const n = this.name;
            if(n) {
                const w = isRooted(this);
                if(w && w.document) {
                    const list = gebtn(w.document, "details", true, false);
                    for(const t of list) {
                        if(t.name == n && t != this) t.open = false;
                    }
                }
            }
        }
/* If this is called while parsing html, to build the tree,
observers are not invoked. The tag is built in its entirety,
with its attributes, then attached to the tree.
so we only need see the attachment. On the other hand, if a
running script calls setAttribute, then we want to observe the change. */
        if(!eb$push$attributes)
            mutFixup(this, 1, name, old);
    }

    setAttributeNS(space, name, v)
    {
        if(!Element.attrNameValid(name)) return;
        if(space && !name.match(/:/)) name = space + ":" + name;
        this.setAttribute(name, v);
    }

    removeAttribute(name)
    {
        if(!(this.eb$xml || this instanceof SVGElement))
            name = name.toLowerCase();
        // special code for style
        if(name == "style" && this.style$2 && this.style$2.dom$class == "CSSStyleDeclaration")
            delete this.style$2;
        if(!this.attributes$2) return;
        if(name.substr(0,5) == "data-") {
            let n = dataCamel(name);
            if(this.dataset$2 && this.dataset$2[n])
                delete this.dataset$2[n];
        }
        // the only simple spilldown is value, we shouldn't delete value,
        // so just set it to ""
        if(Element.spilldown(this, name)) this[name] = "";
        if(Element.spilldownResolve(this, name)) delete this[name];
        if(Element.spilldownResolveURL(this, name)) delete this[name];
        let old = this.attributes$2.removeNamedItem(name);
        if(!old) return; // wasn't there
        if(name == "id" || name == "name" || name == "class")
            markUpwardCollections(this);
        if(name == "name" &&
        this.form && this.form.dom$class == "HTMLFormElement")
            formReindex(this.form);
        if(name === "id") {
            const w = isRooted(this);
            if(w) spillup_id(w, this, old.value, false);
        }
        if(name === "class" && this.classList$2)
            this.classList.mirror$2(this.classList.tokens$2());
        mutFixup(this, 1, name, old.value);
    }

    removeAttributeNS(space, name)
    {
        if(space && !name.match(/:/)) name = space + ":" + name;
        this.removeAttribute(name);
    }

    // return null if no such attribute.
    getAttributeNode(name)
    {
        if(!this.attributes$2) return null;
        if(!(this.eb$xml || this instanceof SVGElement)) name = name.toLowerCase();
        return this.attributes$2.getNamedItem(name);
    }

    // b replaces a if a is present
    setAttributeNode(b)
    {
        if(typeof b != "object" || typeof b.name != "string")
            return null;
        const name = b.name;
        // setNamedItem would do all the work for us, but we wouldn't
        // get all the side effects, like id and classList and mutfixup
        let a = this.attributes.getNamedItem(name);
        if(a) this.removeAttribute(name);
        this.setAttribute(name, b.value);
        return a
    }

    removeAttributeNode(b)
    {
        if(typeof b != "object" || typeof b.name != "string")
            return null;
        this.removeAttribute(b.name);
        return b;
    }

// the all important id property
// as mentioned earlier, this has both spillup and spilldown,
// so is handled by getter and setter, using id$2
    get id()
    {
        let t = this.getAttribute("id");
        if(t === null) t = "" // id was never defined
        if(t === undefined) t = "";
        // if defined it should always be a string
        return typeof t == "string" ? t : t.toString();
    }
    set id(v) { this.setAttribute("id", v)}

    get lang()
    {
        let t = this.getAttribute("lang");
        if(t === null) t = "" // lang was never defined
        if(t === undefined) t = "";
        // if defined it should always be a string
        return typeof t == "string" ? t : t.toString();
    }
    set lang(v) { this.setAttribute("lang", v)}

// carry the xml indicator from the document down to all the elements inside it.
    get eb$xml() { return this.ownerDocument.eb$xml}

    insertAdjacentElement(pos, e)
    {
        let n, p = this.parentNode;
        if(!p || typeof pos != "string") return null;
        switch(pos.toLowerCase()) {
        case "beforebegin": return p.insertBefore(e, this);
        case "afterend":
            n = this.nextSibling;
            return n ? p.insertBefore(e, n) : p.appendChild(e);
        case "beforeend": return this.appendChild(e);
        case "afterbegin": return this.prepend$child(e);
        }
        return null;
    }

    insertAdjacentText(pos, e)
{
        let n, p = this.parentNode;
        if(!p || typeof pos != "string") return null;
        if(typeof e != "string") return null;
        e = document.createTextNode(e);
        return this.insertAdjacentElement(pos, e);
    }

    insertAdjacentHTML(pos, h) {
        // easiest implementation is just to use the power of innerHTML
        let p = document.createElement("p");
        p.innerHTML = h; // the magic
        let s, parent = this.parentNode;
        switch(pos) {
        case "beforebegin":
            while(s = p.firstChild)
                parent.insertBefore(s, this);
            break;
        case "afterbegin":
            while(s = p.lastChild)
                this.insertBefore(s, this.firstChild);
            break;
        case "beforeend":
            while(s = p.firstChild)
                this.appendChild(s);
            break;
        case "afterend":
            while(s = p.lastChild)
                parent.insertBefore(s, this.nextSibling);
            break;
        }
    }

    get children()
    {
        let i = 0, node, nodes = this.childNodes, children = [];
        if(!nodes) return children;
        while(i<nodes.length) {
            node = nodes[i++];
            if (node.nodeType === 1)  children.push(node);
        }
        return children;
    }

    get childElementCount()
    {
        let z=0, u = this.childNodes;
        if(!u) return z;
        for(let i=0; i<u.length; ++i)
            if(u[i].nodeType == 1) ++z;
        return z;
    }

    get firstElementChild()
    {
        let u = this.childNodes;
        if(!u) return null;
        for(let i=0; i<u.length; ++i)
            if(u[i].nodeType == 1) return u[i];
        return null;
    }

    get lastElementChild()
    {
        let u = this.childNodes;
        if(!u) return null;
        for(let i=u.length-1; i>=0; --i)
            if(u[i].nodeType == 1) return u[i];
        return null;
    }

    static getElementSibling (obj,direction) {
        const pn = obj.parentNode;
        if(!pn) return null;
        let j, l = pn.childNodes.length;
        for (j=0; j<l; ++j)
            if (pn.childNodes[j] == obj) break;
        if (j == l) {
            // child not found under parent, error
            return null;
        }
        switch(direction) {
        case "previous":
            for(--j; j>=0; --j)
                if(pn.childNodes[j].nodeType == 1)
                    return pn.childNodes[j];
            return null;
        case "next":
            for(++j; j<l; ++j)
                if(pn.childNodes[j].nodeType == 1)
                    return pn.childNodes[j];
            return null;
        default:
            return null;
        }
    }

    get nextElementSibling()
    {
        return Element.getElementSibling(this,"next");
    }

    get previousElementSibling()
    {
        return Element.getElementSibling(this,"previous");
    }

    // out with the old children, in with these
    replaceChildren()
    {
        while(this.firstChild) this.removeChild(this.firstChild);
        this.append(...arguments);
    }

    append()
    {
        const additions = [];
        for(let c of arguments) {
            // anything that is not a node becomes text
            if(!(c && typeof c == "object" && c.nodeType)) c = document.createTextNode("" + c);
            if(c.nodeType == 11) { // descend into fragment
                // make one mutation record to delete all the nodes under fragment
                // but fragment isn't rooted and it shouldn't matter.
                const deletions = [];
                for(let f of Array.from(c.childNodes)) {
                    if(f.nodeType == 11) { alert3("append fragment recursion"); continue; }
                    c.removeChild$nm(f);
                    this.appendChild$nm(f);
                    additions.push(f);
                    deletions.push(f);
                }
                checkUpward(c);
                mutFixup(c, 0, 0, deletions);
                continue;
            }
            c.remove();
            this.appendChild$nm(c);
            additions.push(c);
        }
        checkUpward(this);
        mutFixup(this, 0, additions, null);
    }

    prepend()
    {
        const additions = [];
        const first = this.firstChild;
        for(let c of arguments) {
            // anything that is not a node becomes text
            if(!(c && typeof c == "object" && c.nodeType)) c = document.createTextNode("" + c);
            if(c.nodeType == 11) { // descend into fragment
                const deletions = [];
                for(let f of Array.from(c.childNodes)) {
                    if(f.nodeType == 11) { alert3("prepend fragment recursion"); continue; }
                    c.removeChild$nm(f);
                    this.insertBefore$nm(f, first);
                    additions.push(f);
                    deletions.push(f);
                }
                checkUpward(c);
                mutFixup(c, 0, 0, deletions);
                continue;
            }
        c.remove();
            this.insertBefore$nm(c, first);
            additions.push(c);
        }
        checkUpward(this);
        mutFixup(this, 0, additions, null);
    }

    before()
    {
        const p = this.parentNode;
        if(!p) return;
        const additions = [];
        for(let c of arguments) {
            // anything that is not a node becomes text
            if(!(c && typeof c == "object" && c.nodeType)) c = document.createTextNode("" + c);
            if(c.nodeType == 11) { // descend into fragment
                const deletions = [];
                for(let f of Array.from(c.childNodes)) {
                    if(f.nodeType == 11) { alert3("before fragment recursion"); continue; }
                    c.removeChild$nm(f);
                    p.insertBefore$nm(f, this);
                    additions.push(f);
                    deletions.push(f);
                }
                checkUpward(c);
                mutFixup(c, 0, 0, deletions);
                continue;
            }
            c.remove();
            p.insertBefore$nm(c, this);
            additions.push(c);
        }
        checkUpward(this);
        mutFixup(p, 0, additions, null);
    }

    after()
    {
        const p = this.parentNode;
        if(!p) return;
        const n = this.nextSibling;
        const additions = [];
        for(let c of arguments) {
            // anything that is not a node becomes text
            if(!(c && typeof c == "object" && c.nodeType)) c = document.createTextNode("" + c);
            if(c.nodeType == 11) { // descend into fragment
                const deletions = [];
                for(let f of Array.from(c.childNodes)) {
                    if(f.nodeType == 11) { alert3("after fragment recursion"); continue; }
                    c.removeChild$nm(f);
                    p.insertBefore$nm(f, n);
                    additions.push(f);
                    deletions.push(f);
                }
                checkUpward(c);
                mutFixup(c, 0, 0, deletions);
                continue;
            }
            c.remove();
            p.insertBefore$nm(c, n);
            additions.push(c);
        }
        checkUpward(this);
        mutFixup(p, 0, additions, null);
    }

    replaceWith()
    {
        const p = this.parentNode;
        if(!p) return;
        const n = this.nextSibling;
        const additions = [];
        for(let c of arguments) {
            // anything that is not a node becomes text
            if(!(c && typeof c == "object" && c.nodeType)) c = document.createTextNode("" + c);
            if(c.nodeType == 11) { // descend into fragment
                const deletions = [];
                for(let f of Array.from(c.childNodes)) {
                    if(f.nodeType == 11) { alert3("replaceWith fragment recursion"); continue; }
                    c.removeChild$nm(f);
                    p.insertBefore$nm(f, n);
                    additions.push(f);
                    deletions.push(f);
                }
                checkUpward(c);
                mutFixup(c, 0, 0, deletions);
                continue;
            }
            c.remove();
            p.insertBefore$nm(c, n);
            additions.push(c);
        }
        p.removeChild$nm(this);
        checkUpward(p);
        mutFixup(p, 0, additions, this);
    }

// replaceChildren not yet implemented

    replaceChild(newc, oldc)
    {
        let lastentry, nextinline;
        const l = this.childNodes.length;
        for(let i=0; i<l; ++i) {
            if(this.childNodes[i] != oldc) continue;
            if(i == l-1) lastentry = true;
            else {
                lastentry = false;
                nextinline = this.childNodes[i+1];
            }
            this.removeChild(oldc);
            if(lastentry) this.appendChild(newc);
            else this.insertBefore(newc, nextinline);
            break;
        }
    }

    remove()
    {
        if(this.parentNode)
            this.parentNode.removeChild(this);
    }

/* I want a native method to go on the prototype, becoming an instance method,
but a direct assignment puts it on "this", as part of the constructor,
even though it's not in constructor.  Highly confusing!
    matches = querySelector0;
So I have to do something different.
I could wrap it in a function but that offends me.
Here is the way. */
    static { this.prototype.matches = querySelector0; }

    closest(s)
    {
        let u = this;
        while(u.nodeType == 1) {
            if(u.matches(s)) return u;
            u = u.parentNode;
        }
        return null;
    }

    get className()
    {
        let c = this.getAttribute("class");
        return c === null ? "" : c;
    }
    set className(h) { this.setAttribute("class", h); }

// cl$present tells gebcn() in shared.js that this node has a classList
    static { this.prototype.cl$present = true; }

    get classList() {
        if(!this.classList$2)
            odp(this, "classList$2", {value: new DOMTokenList(this)});
        return this.classList$2;
    }

// this is recursive
    static htmlString(t)
    {
        if(t.nodeType == 3) return t.data;
        if(t.nodeType == 4) return "<![Cdata[" + t.text + "]]>";
        if(t.nodeType == 8) return "<!--" + t.data + "-->";
        if(t.nodeType != 1) return "";
        let s = "<" + (t.nodeName ? t.nodeName.toLowerCase() : "x");
        if(t.attributes$2) {
            for(let l = 0; l < t.attributes$2.length; ++l) {
                const a = t.attributes$2[l];
                // we need to html escape certain characters, which I do a few of.
                s += ` ${a.name}="${simpleHtmlEscape(a.value.toString())}"`
            }
        }
        s += '>';
        if(t.childNodes)
            for(let i=0; i<t.childNodes.length; ++i)
                s += Element.htmlString(t.childNodes[i]);
        s += "</";
        s += (t.nodeName ? t.nodeName.toLowerCase() : "x");
        s += '>';
        return s;
    }

    get outerHTML() { return Element.htmlString(this); }

// Chrome does this with one mutation record.
    set outerHTML(h)
    {
        const p = this.parentNode;
        if(!p) return;
        // fragment doesn't allow innerHTML so we have to put it somewhere else
        let div = document.createElement("div"); // place to expand the html
        div.innerHTML = h;
        let frag = document.createDocumentFragment();
        while(div.firstChild) frag.appendChild$nm(div.firstChild);
        this.replaceWith(frag);
    }

    get shadowRoot()
    {
        let r = this.eb$shadowRoot;
        if(r && r.nodeName == "SHADOWROOT" && r.mode == "open") return r;
        return null;
    }

    attachShadow(o)
    {
        // I should have a list of allowed tags here, but custom tags are allowed,
        // and I don't know how to determine that,
        // so I'll just reject a few tags.
        let nn = this.nodeName;
        if(nn == "A" || nn == "FRAME" || nn == "IFRAME" ||
        nn == "#document" || nn == "#text" || nn == "#comment" ||
        nn == "TABLE" || nn == "TH" || nn == "TD" || nn == "TR" || nn == "FORM" || nn == "INPUT" ||
        nn == "SHADOWROOT") // no shadow root within a shadow root
            return null;
        if(this.shadowRoot) {
            alert3(`duplicate shadowRoot on tag ${this.eb$seqno}`);
            // chrome throws an exception here. We will too,
            // though perhaps a different kind, as shadowRoot is not writable.
        }
        let r = document.createElement("ShadowRoot");
        odp(this, "eb$shadowRoot", {value:r});
        odp(r, "eb$shadowNode", {value:this});
        r.mode = "open";
        r.delegatesFocus = false;
        r.slotAssignment = "";
        if(typeof o == "object") {
            if(o.mode) r.mode = o.mode;
            if(o.delegatesFocus) r.delegatesFocus = o.delegatesFocus;
            if(o.slotAssignment) r.slotAssignment = o.slotAssignment;
        }
        return r;
    }

// Visual. Doesn't mean anything to us, but should probably exist.
    static {
        const tp = this.prototype;
        tp.clientTop = 0;
        tp.clientHeight = 16;
        tp.clientWidth = 120;
        tp.scrollHeight = 16;
        tp.scrollWidth = 120;
        tp.scrollTop = 0;
        tp.scrollLeft = 0;
        tp.dir = "auto";
        tp.scroll = eb$voidfunction;
        tp.scrollBy = eb$voidfunction;
        tp.scrollByLines = eb$voidfunction;
        tp.scrollByPages = eb$voidfunction;
        tp.scrollTo = eb$voidfunction;
        tp.scrollIntoView = eb$voidfunction;
    }

}
swdc(Element);

/* Element bifurcates into HTMLElement and SVGElement.
The former is far more important to us, as it becomes the classes
driving the websites we hope to render.
The latter is visual imagery, drawing pictures on the screen.
But the SVG classes should exist.
Javascript may reference them, and blow up if they're not there.
Some of them have instance methods and properties, and maybe we need those too,
but I hope not. I'm going to start with the classes themselves,
and hope that is sufficient.
If we need a few instance methods we can sprinkle them in;
if we need a lot then we have to write out the classes long-hand.
For now they are merely classes, and this is table driven.
At some point we should check with the specs and create the whole SVG tree;
it is merely a matter of enhancing this table. */

for (const e of [
    ["SVGElement", "Element"],
    ["SVGGraphicsElement", "SVGElement"],
    ["SVGTitleElement", "SVGElement"],
    ["SVGStyleElement", "SVGElement"],
    ["SVGStopElement", "SVGElement"],
    ["SVGMaskElement", "SVGElement"],
    ["SVGGradientElement", "SVGElement"],
    ["SVGLinearGradientElement", "SVGGradientElement"],
    ["SVGGeometryElement", "SVGGraphicsElement"],
    ["SVGDefsElement", "SVGGraphicsElement"],
    ["SVGUseElement", "SVGGraphicsElement"],
    ["SVGPolygonElement", "SVGGeometryElement"],
    ["SVGRectElement", "SVGGeometryElement"],
    ["SVGEllipseElement", "SVGGeometryElement"],
    ["SVGGElement", "SVGGraphicsElement"],
    ["SVGSVGElement", "SVGGraphicsElement"],
    ["SVGPathElement", "SVGGeometryElement"],
])
    swde(e[0], class extends window[e[1]] { constructor() { super(); } });

// these have node type 1, just like HTMLElement.
SVGElement.prototype.nodeType = 1;
// We lay nothing out, so the box of a shape is empty, like getBoundingClientRect.
SVGGraphicsElement.prototype.getBBox = function() { return {x: 0, y: 0, width: 0, height: 0}; };

// The html element, which spans the DOM nodes that you know and love.
this.HTMLElement = class HTMLElement extends Element
{
    constructor() { super(); }

    static {
        const tp = this.prototype;
        tp.nodeType = 1;
        tp.ariaHidden = false;
        this.nameSpillNodes = {
          INPUT:true, BUTTON:true, SELECT:true,
          FORM:true, IFRAME:true, FRAME:true,
          // is it really img or image? Are they equivalent?
          IMAGE:true, IMG:true,
          TEXTAREA:true, DETAILS:true, A:true
        };
    }

    get nodeValue()
    {
        return (this.nodeType == 3 || this.nodeType == 8) ? this.data :
        this.nodeType == 4 ? this.text : null;
    }

    set nodeValue(h)
    {
        if(this.nodeType == 3 || this.nodeType == 8) this.data = h;
        if (this.nodeType == 4) this.text = h ;
    }

// style object is on demand
    get style()
    {
        if (!this.style$2) {
            this.style$2 = new CSSStyleDeclaration;
            this.style$2.element = this;
        }
        return this.style$2;
    }

    get hidden() { return this.hasAttribute("hidden"); }
    set hidden(v) { if(v === false) this.removeAttribute("hidden"); else this.setAttribute("hidden", ""); }

// name property spills up and down for input, acid test 53
    static nameSpill(n)     { return  HTMLElement.nameSpillNodes[n.nodeName]; }
    get name()
    {
        if(!HTMLElement.nameSpill(this)) return this.name$2 ;
        let t = this.getAttribute("name");
        if(t === null) t = "" // name was never defined
        if(t === undefined) t = "";
        // if defined it should always be a string
        return typeof t == "string" ? t : t.toString();
    }

    set name(n)
    {
        if(!HTMLElement.nameSpill(this)) {
            odp(this, "name$2", {value:n,writable:true,configurable:true});
            return;
        }
        this.setAttribute("name", n);
    }

    get title() {
        const t = this.getAttribute("title");
        // acid test 3 has numbers for titles
        const y = typeof t;
        return y == "string" || y == "number" ? t : undefined;
    }
    set title(v) { this.setAttribute("title", v);}

    get role() { return this.getAttribute("role"); }
    set role(v) { this.setAttribute("role", v); }

    click()
    {
        if (!this.disabled) this.dispatchEvent(new PointerEvent("click",
            {bubbles: true, cancelable: true, composed: true, pointerId: -1}));
    }

// helper functions for textContent
// First function is recursive and gathers text and data sections.
    static gatherText(t)
    {
        let a = [];
        if(t.nodeType == 3 || t.nodeType == 4) // text or cdata
            a.push(t);
        for(let c of t.childNodes)
            a = a.concat(HTMLElement.gatherText(c));
        return a;
    }

    static textUnder(top)
    {
        const nn = top.nodeName;
        if(nn == "#text") return top.data;
        if(nn == "SCRIPT" || nn == "#cdata-section") return top.text;
        let answer = "", part;
        const t = HTMLElement.gatherText(top);
        for(let u of t) {
            part = u.nodeValue;
            if(part) answer += part;
        }
        return answer;
    }

    static newTextUnder(top, s)
    {
        if(top.nodeName == "#text") {
            top.data = s;
            // don't mutFixup here; the text setter does it
            return;
        }
        const oldlist = Array.from(top.childNodes); // make a copy
        while(top.firstChild) top.removeChild$nm(top.firstChild);
        // do nothing if s is undefined, or null, or the empty string
        if(s) {
            let newtext = document.createTextNode(s);
            top.appendChild$nm(newtext);
            mutFixup(top, 0, [newtext], oldlist);
        } else {
            mutFixup(top, 0, 0, oldlist);
        }
        checkUpward(top);
    }

get textContent() { return HTMLElement.textUnder(this); }
set textContent(h) { HTMLElement.newTextUnder(this, h); }
get innerText() { return HTMLElement.textUnder(this); }
set innerText(h) { return HTMLElement.newTextUnder(this, h); }

// visual
    static {
        const tp = this.prototype;
        tp.offsetHeight = 1.0;
        tp.offsetWidth = 1.0;
        tp.offsetTop = 0.0;
        tp.offsetLeft = 0.0;
    }

};
swdc(HTMLElement);

// Even before <html>, we might have a DocType directive.
class DocType extends HTMLElement
{
    constructor() { super(); }
    static {
        const tp = this.prototype;
        tp.nodeType = 10;
        tp.nodeName = "DOCTYPE";
    }
}
swdc(DocType);
// its name in the standard
swp("DocumentType", DocType);

// <html>
class HTMLHtmlElement extends HTMLElement
{
    constructor() { super(); }
    // this getter is needed by the function isRooted()
    get eb$win() { return this.parentNode ? this.parentNode.defaultView : undefined; }
    static {
        const tp = this.prototype;
        tp.doScroll = eb$voidfunction;
        tp.clientHeight = 768;
        tp.clientWidth = 1024;
        tp.offsetHeight = 768;
        tp.offsetWidth = 1024;
        tp.scrollHeight = 768;
        tp.scrollWidth = 1024;
        tp.scrollTop = 0;
        tp.scrollLeft = 0;
    }
}
swdc(HTMLHtmlElement);

// <head>
class HTMLHeadElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLHeadElement);

// <body>
class HTMLBodyElement extends HTMLElement
{
    constructor() { super(); }
    static {
        const tp = this.prototype;
        // I don't know which classes should have these visual defaults.
        // They're sort of all over the place.
        tp.doScroll = eb$voidfunction;
        tp.clientHeight = 768;
        tp.clientWidth = 1024;
        tp.offsetHeight = 768;
        tp.offsetWidth = 1024;
        tp.scrollHeight = 768;
        tp.scrollWidth = 1024;
        tp.scrollTop = 0;
        tp.scrollLeft = 0;
    }

    // secret way of setting body.innerHTML
    // used by document.write() when it clobbers the entire document
    eb$dbih(s) { this.innerHTML = s; }
}
swdc(HTMLBodyElement);

// <meta>
class HTMLMetaElement extends HTMLElement
{
    constructor() { super(); }
    get httpEquiv() { return this.getAttribute("http-equiv"); }
    set httpEquiv(h) { this.setAttribute("http-equiv", h); }
    get content() { return this.getAttribute("content"); }
    set content(h) { this.setAttribute("content", h); }
}
swdc(HTMLMetaElement);

// <link>
class HTMLLinkElement extends HTMLElement
{
    constructor() { super(); }
    get relList()
    {
        // It's a list but why would it ever be more than one?
        const a = [];
        if(this.rel) a.push(this.rel);
        // edbrowse only supports stylesheet
        a.supports = (s) => s === "stylesheet";
        return a;
    }
}
swdc(HTMLLinkElement);

// <title>
class HTMLTitleElement extends HTMLElement
{
    constructor() { super(); }
    get text() { return this.firstChild && this.firstChild.nodeName == "#text" && this.firstChild.data || "";}
    // setter should change the title of the document, not yet implemented
}
swdc(HTMLTitleElement);

// <base>
class HTMLBaseElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLBaseElement);

// I have no idea which of these properties and methods belong
// in Document, and which in HTMLDocument.
class Document extends Node
{
    constructor()
    {
        super();
        this.readyState$2 = "interactive";
    }

    toString() { return "[object Document]" };

    static {
        const tp = this.prototype;
        tp.nodeName = "#document"
        tp.tagName = "document"
        tp.nodeType = 9
        tp.activeElement = null;
        tp.defaultView = window;
        tp.visibilityState = "visible"
        tp.getElementById = mw$.getElementById
        tp.getElementsByName = mw$.getElementsByName;
    }

    get documentElement()
    {
        for(let e of this.childNodes)
            if(e.nodeName == "HTML") return e;
        alert3("HTML not found in documentElement getter");
        return null;
    }

// We need a helper function to get and set document.head and document.body.
// But why would anyone ever want to set those?
// Somebody did somewhere, or I wouldn't have written the function.
// Probably an xml document.
    static getHeadBody(t, which)
        {
        let e = t.documentElement;
        if(!e) return null;
        for(let i=0; i<e.childNodes.length; ++i)
            if(e.childNodes[i].nodeName.toUpperCase() == which)
                return e.childNodes[i];
        alert3(`missing ${which} node`);
        return null;
    }

    static setHeadBody(t, which, h)
    {
        let i, e = t.documentElement;
        if(!e) return;
        for(i=0; i<e.childNodes.length; ++i)
            if(e.childNodes[i].nodeName.toUpperCase() == which) break;
        if(i < e.childNodes.length) e.removeChild(e.childNodes[i]);
        else i=0;
        if(h) {
            if(h.nodeName.toUpperCase() != which) {
                alert3(`${which} expected, but you passed in node ${h.nodeName}`);
                h.nodeName = which;
            }
            if(i == e.childNodes.length) e.appendChild(h);
            else e.insertBefore(h, e.childNodes[i]);
        }
    }

    get head() { return Document.getHeadBody(this, "HEAD") ; }
    set head(h) { Document.setHeadBody(this, "HEAD", h) ; }
    get body() { return Document.getHeadBody(this, "BODY") ; }
    set body(h) { Document.setHeadBody(this, "BODY", h) ; }
    // scrollingElement makes no sense in edbrowse, I think body is our best bet
    get scrollingElement() { return this.body; }
    get URL() { return this.location ? this.location.toString() : null }
    get documentURI() { return this.URL}
    // cookie getter setter are native; have to call them with this
    get cookie() { return eb$getcook.call(this); }
    set cookie(h) { eb$setcook.call(this, h); }

    // make sure readyState is readonly
    get readyState() { return this.readyState$2 ? this.readyState$2 : null}

/* The various create functions aren't just on document, they are instance
methods of the Document class. Hence they belong here.
createElement has a line that turns P into HTMLParagraphElement,
although we haven't seen HTMLParagraphElement, or any of those classes yet.
That's ok - by the time this function is actually invoked,
all those classes will exist. */

    createEvent(unused) { return new Event; }

    createTextNode(t)
    {
        if(t == undefined) t = "";
        const c = new Text(t);
        domLinkage('c', c, "text");
        characterDataC(c.eb$seqno, c.data$2);
        return c;
    }

    createComment(t)
    {
        if(t == undefined) t = "";
        const c = new Comment(t);
        domLinkage('c', c, "comment");
        return c;
    }

    createDocumentFragment()
    {
        const c = this.createElement("fragment");
        return c;
    }

    createCDATASection(t)
    {
        if(t == undefined) t = "";
        const c = new CDATASection(t);
        domLinkage('c', c, "cdata");
        return c;
    }

    createElement(s)
    {
        let c;
        if(!s) { // a null or missing argument
            alert3("bad createElement( type" + typeof s + ')');
            return null;
        }
        let t = s.toLowerCase();

// check for custom elements first
        let x = customElements.get(s);
        if(x) { // here we go
            c = new x;
            if(c.appendChild !== Node.prototype.appendChild) {
                alert3(`${s} is not an extension of Node and may not work properly`);
                // add the methods we need to make this behave like a node
                // these are functions, not getters, like firstChild
                for(let f of ["appendChild1", "appendChild2", "appendChild3",
                "appendChild", "removeChild", "insertBefore", "prepend$child"])
                    c[f] = Node.prototype[f];
                for(let f of ["getAttribute", "hasAttribute", "setAttribute",
                "removeAttribute"])
                    c[f] = Element.prototype[f];
                // It's not a Node, so we don't have childNodes yet.
                odp(c, "childNodes", {value: new NodeList})
                odp(c, "parentNode", {value: null, writable: true, configurable:true})
            }
// custom elements like regular elements are upper case
            s = s.toUpperCase();
            odp(c, "nodeName", {value:s,writable:true,configurable:true});
            odp(c, "tagName", {value:s,writable:true,configurable:true});
            odp(c, "connectedCallback$pending", {value:!!c.connectedCallback, writable:true});
            odp(c, "disconnectedCallback$pending", {value:false, writable: true});
            domLinkage('c', c, t);
            return c;
        } // end of custom element

        if(!t.match(/^[a-z:\d_-]+$/) || t.match(/^[\d_-]/)) {
            alert3("bad createElement(" + t + ')');
            // acid3 says we should throw an exception here.
            // But we get these kinds of strings from www.oranges.com all the time.
            // I'll just return null and tweak acid3 accordingly.
            // throw error code 5
            return null;
        }

        switch(t) {
        case "shadowroot": c = new ShadowRoot; break;
        case "head": c = new HTMLHeadElement; break;
        case "body": c = new HTMLBodyElement; break;
        case "object": c = new HTMLObjectElement; break;
        case "a": c = new HTMLAnchorElement; break;
        case "area": c = new HTMLAreaElement; break;
        case "image": t = "img";
        case "img": c = new HTMLImageElement; break;
        case "link": c = new HTMLLinkElement; break;
        case "meta": c = new HTMLMetaElement; break;
        case "base": c = new HTMLBaseElement; break;
        case "cssstyledeclaration":
            c = new CSSStyleDeclaration; c.element = null; break;
        case "script": c = new HTMLScriptElement; break;
        case "template": c = new HTMLTemplateElement; break;
        case "document": c = new Document; break;
        case "root": c = new HTMLHtmlElement; s = "html"; break;
        case "div": c = new HTMLDivElement; break;
        case "span": c = new HTMLSpanElement; break;
        case "label": c = new HTMLLabelElement; break;
        case "hr": c = new HTMLHRElement; break;
        case "blockquote": case "q": c = new HTMLQuoteElement; break;
        case "details": c = new HTMLDetailsElement; break;
        case "slot": c = new HTMLSlotElement; break;
        case "dialog": c = new HTMLDialogElement; break;
        case "title":
            // in isolation, I have no idea if this is an html title or an svg title.
            // we just have to guess.
            c = new HTMLTitleElement; break;
        case "style":
            // in isolation, I have no idea if this is an html title or an svg title.
            // we just have to guess.
            c = new HTMLStyleElement; break;
        case "p": c = new HTMLParagraphElement; break;
        case "ol": c = new HTMLOListElement; break;
        case "ul": c = new HTMLUListElement; break;
        case "dl": c = new HTMLDListElement; break;
        case "li": c = new HTMLLIElement; break;
        case "h1": case "h2": case "h3": case "h4": case "h5": case "H6": c = new HTMLHeadingElement; break;
        case "header": c = new Header; break;
        case "footer": c = new Footer; break;
        case "table": c = new HTMLTableElement; break;
        case "tr": c = new HTMLTableRowElement; break;
        case "td": c = new HTMLTableCellElement; break;
        case "caption": c = new HTMLTableCaptionElement; break;
        case "thead": case "tbody": case "tfoot":
            c = new HTMLTableSectionElement; break;
        case "canvas": c = new HTMLCanvasElement; break;
        case "audio": c = new HTMLAudioElement; break;
        case "video": c = new HTMLVideoElement; break;
        case "fragment": c = new DocumentFragment; break;
        case "frame": c = new HTMLFrameElement; break;
        case "iframe": c = new HTMLIFrameElement; break;
        case "select": c = new HTMLSelectElement; break;
        case "optgroup": c = new HTMLOptGroupElement; break;
        case "option": c = new Option; break;
        case "form": c = new HTMLFormElement; break;
        case "fieldset": c = new HTMLFieldSetElement; break;
        case "legend": c = new HTMLLegendElement; break;
        case "input": c = new HTMLInputElement; break;
        case "textarea": c = new HTMLTextAreaElement; break;
        case "element": c = new Element; break;
        case "button": c = new HTMLButtonElement; break;
        case "article": case "section": c = new HTMLElement; break;
        case "time": c = new HTMLTimeElement; break;
        default:
            // alert("createElement default " + s);
            c = new HTMLUnknownElement;
        }

// Split on : if this comes from a name space
        const colon = t.split(':');
        if(colon.length == 2) {
            odp(c, "nodeName", {value:t,writable:true,configurable:true});
            odp(c, "tagName", {value:t,writable:true,configurable:true});
            c.prefix = colon[0], c.localName = colon[1];
        } else if(c.nodeType == 1) {
            let s2 = s;
            if(!this.eb$xml) { // not xml, we have to fix the case
                if(c instanceof SVGElement) {
                    s2 = s.toLowerCase();
                    // how many of these compound words are there?
                    if(s2 == "lineargradient") s2 = "linearGradient";
                } else s2 = s.toUpperCase();
            }
            odp(c, "nodeName", {value:s2,writable:true,configurable:true});
            odp(c, "tagName", {value:s2,writable:true,configurable:true});
        }
        if(t == "input") { // name and type are automatic attributes acid test 53
            c.name = c.type = "";
        }
        domLinkage('c', c, s);
        return c;
    } 

    createElementNS(nsurl,s)
    {
        let mismatch = false;
        // An svg element gets its svg class, as it does when the parser finds it.
        // This is how scripts draw, so they expect methods like getBBox.
        if(nsurl == "http://www.w3.org/2000/svg" && typeof s == "string" && s.match(/^[a-zA-Z][\w-]*$/)) {
            const svgclass = {svg: "SVGSVGElement", path: "SVGPathElement",
            polygon: "SVGPolygonElement", ellipse: "SVGEllipseElement",
            rect: "SVGRectElement", linearGradient: "SVGLinearGradientElement",
            defs: "SVGDefsElement", stop: "SVGStopElement", mask: "SVGMaskElement",
            use: "SVGUseElement", g: "SVGGElement", title: "SVGTitleElement",
            style: "SVGStyleElement"};
            const c = new window[svgclass[s] || "SVGElement"];
            odp(c, "nodeName", {value:s,writable:true,configurable:true});
            odp(c, "tagName", {value:s,writable:true,configurable:true});
            c.namespaceURI = new z$URL(nsurl);
            c.prefix = "";
            c.localName = s;
            domLinkage('c', c, s);
            return c;
        }
        let u = this.createElement(s);
        if(!u) return null;
        if(!nsurl) nsurl = "";
        u.namespaceURI = new z$URL(nsurl);
        // prefix and url have to fit together, I guess.
        if(!s.match(/:/)) {
            // no colon, let it pass
            u.prefix = "";
            u.localName = s.toLowerCase();
            u.tagName = u.nodeName = u.nodeName.toLowerCase();
            return u;
        }
        // There's a colon, and a prefix, and it has to be real.
        if(u.prefix == "prefix") {
            ; // ok
        } else if(u.prefix == "html") {
            if(nsurl != "http://www.w3.org/1999/xhtml") mismatch = true;
        } else if(u.prefix == "svg") {
            if(nsurl != "http://www.w3.org/2000/svg") mismatch = true;
        } else if(u.prefix == "xbl") {
            if(nsurl != "http://www.mozilla.org/xbl") mismatch = true;
        } else if(u.prefix == "xul") {
            if(nsurl != "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul") mismatch = true;
        } else if(u.prefix == "xmlns") {
            if(nsurl != "http://www.w3.org/2000/xmlns/") mismatch = true;
        } else mismatch = true;
        if(mismatch) {
            alert3("bad createElementNS(" + nsurl + "," + s + ')');
            // throw error code 14
            return null;
        }
        return u;
    }

    createRange() { return new Range(); }

}
swdc(Document);

class HTMLDocument extends Document
{
    constructor() { super(); }
    toString() { return "[object HTMLDocument]" };

    appendChild(c)
    {
        if(c.nodeType == 1) { // only one element allowed
            // I would call document.firstElementChild,
            // but document is not an instance of Element.
            for(let k of this.childNodes)
                if(k.nodeType == 1) {
                    const e = new Error("document can only contain one element");
                    e.code = e.HIERARCHY_REQUEST_ERR;
                    throw e;
                }
        }
        // I have no way to add other things to document in the C world.
        // This works in js, but produces the error
        // tagFromObject() returns null  in C
        Node.prototype.appendChild.call(this, c);
        return c;
    }

    insertBefore(c, point)
    {
        if(c.nodeType == 1) { // only one element allowed
            for(let k of this.childNodes)
                if(k.nodeType == 1) {
                    const e = new Error("document can only contain one element");
                    e.code = e.HIERARCHY_REQUEST_ERR;
                    throw e;
                }
        }
        Node.prototype.insertBefore.call(this, c, point);
    }

}
swdc(HTMLDocument);

// And now, drumroll please, as we create the document.
odp(this, "document", {value: new HTMLDocument});

// Now that we have document in hand, establish it as the ownerDocument
// for all nodes created under this window.
Node.prototype.ownerDocument = document;

class DocumentFragment extends HTMLElement
{
    constructor() { super(); }
    static {
        const tp = this.prototype;
        tp.nodeType = 11;
        tp.nodeName = tp.tagName = "#document-fragment";
        tp.getElementById = mw$.getElementById
    }
}
swdc(DocumentFragment);

class Text extends HTMLElement
{
    constructor()
    {
        super();
        odp(this, "data$2", {value:"",writable:true});
        if(arguments.length > 0) this.data$2 += arguments[0];
    }
    static {
        const tp = this.prototype;
        // note that nodeName is lower case
        tp.nodeName = tp.tagName = "#text";
        tp.nodeType = 3;
    }

    get data() { return this.data$2; }
    // setter insures data is always a string, because js might:
    // t.data = 7;  ...  if(t.data.match(/x/) ...
    // have to call mutFixup, observer could be watching by characterData
    set data(h)
    {
        const old = this.data$2;
        this.data$2 = h + "";
        // pass the change back to C to render
        characterDataC(this.eb$seqno, this.data$2);
        mutFixup(this, 2, "text", old);
    }
}
swdc(Text);

class CDATASection extends Text
{
    constructor()
    {
        super();
        this.data = "";
        if(arguments.length > 0) this.data += arguments[0];
    }
    static {
        const tp = this.prototype;
        // note that nodeName is lower case
        tp.nodeName = tp.tagName = "#cdata-section";
        tp.nodeType = 4;
    }
}
swdc(CDATASection);

// <!--   -->
class Comment extends HTMLElement
{
    constructor()
    {
        super();
        this.data = "";
        if(arguments.length > 0) this.data += arguments[0];
    }
    static {
        const tp = this.prototype;
        // note that nodeName is lower case
        tp.nodeName = tp.tagName = "#comment";
        tp.nodeType = 8;
    }
}
swdc(Comment);

class CharacterData extends Node
{
    constructor() { super(); }
}
swdc(CharacterData);

class ProcessingInstruction extends CharacterData
{
    constructor() { super(); }
    static { this.prototype.sheet = null; }
}
swdc(ProcessingInstruction);

// <p>
class HTMLParagraphElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLParagraphElement);

// <div>
class HTMLDivElement extends HTMLElement
{
    constructor() { super(); }
    static {
        const tp = this.prototype;
        tp.doScroll = eb$voidfunction;
        tp.align = "left";
    }
}
swdc(HTMLDivElement);

// <span>
class HTMLSpanElement extends HTMLElement
{
    constructor() { super(); }
    static { this.prototype.doScroll = eb$voidfunction; }
}
swdc(HTMLSpanElement);

// <a>
class HTMLAnchorElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLAnchorElement);

// <area>
class HTMLAreaElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLAreaElement);

// <frame>
class HTMLFrameElement extends HTMLElement
{
    constructor() { super(); }
    get contentWindow() { return eb$getter_cw.call(this); }
    get contentDocument() { return eb$getter_cd.call(this); }
    static { this.prototype.is$frame = true; }
}
swdc(HTMLFrameElement);

// <iframe>
class HTMLIFrameElement extends HTMLFrameElement
{
    constructor() { super(); }
}
swdc(HTMLIFrameElement);

// <hr>
class HTMLHRElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLHRElement);

// <legend>
class HTMLLegendElement extends HTMLElement
{
    constructor() { super(); }
    get form() {
        let p = this.parentNode;
        return p && p.dom$class == "HTMLFieldSetElement" ? p.form : null;
    }
}
swdc(HTMLLegendElement);

// <q>
class HTMLQuoteElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLQuoteElement);

// <img>
class HTMLImageElement extends HTMLElement
{
    constructor() { super(); }
    get alt() { return this.getAttribute("alt"); }
    set alt(v) { this.setAttribute("alt", v); }
    // we never decode an image, so there is nothing to wait for
    decode() { return Promise.resolve(); }
}
swdc(HTMLImageElement);
window.Image = HTMLImageElement; // alias

// <ol>
class HTMLOListElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLOListElement);

// <ul>
class HTMLUListElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLUListElement);

// <dl>
class HTMLDListElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLDListElement);

// <li>
class HTMLLIElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLLIElement);

// <label>
class HTMLLabelElement extends HTMLElement
{
    constructor() { super(); }
    get htmlFor() { return this.getAttribute("for"); }
    set htmlFor(v) { this.setAttribute("for", v); }
}
swdc(HTMLLabelElement);

// <h1>
class HTMLHeadingElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLHeadingElement);

// <header>
class Header extends HTMLElement
{
    constructor() { super(); }
    toString() { return '[object HTMLElement]'; }
}
swdc(Header);

// <footer>
class Footer extends HTMLElement
{
    constructor() { super(); }
    toString() { return '[object HTMLElement]'; }
}
swdc(Footer);

// <script>
class HTMLScriptElement extends HTMLElement
{
    constructor() { super(); }

    get defer() { return this.hasAttribute("defer"); }
    set defer(v) { if(v === false) this.removeAttribute("defer"); else this.setAttribute("defer", ""); }
    get noModule() { return this.hasAttribute("nomodule"); }
    set noModule(v) { if(v === false) this.removeAttribute("nomodule"); else this.setAttribute("nomodule", ""); }
    get async() { return this.hasAttribute("async"); }
    set async(v) { if(v === false) this.removeAttribute("async"); else this.setAttribute("async", ""); }

    get type() {
        let t = this.getAttribute("type");
        if(!t) t = "";
        return t;
    }
    set type(v) { this.setAttribute("type", v); }

    static supports(t) {
        if(typeof t != "string") return false;
        t = t.toLowerCase();
        if(t.match(/\bjavascript\b/)) return true;
        if(t.match(/\bjson\b/)) return true;
        return false;
    }
    static {
        const tp = this.prototype;
        tp.eb$step = 0;
        tp.text = "";
    }
}
swdc(HTMLScriptElement);

// <form>
class HTMLFormElement extends HTMLElement
{
    constructor() {
        super();
        this.elements = [];
    }
    toString() {return "HTMLFormControlsCollection"; }
    get length() { return this.elements.length; }

    static {
        const tp = this.prototype;
        tp.submit = eb$formSubmit;
        tp.reset = eb$formReset;
    }
}
swdc(HTMLFormElement);

// <input>
class HTMLInputElement extends HTMLElement
{
    constructor()
    {
        super();
        this.validity = new Validity;
        this.validity.owner = this;
    }

    static {
        const tp = this.prototype;
        tp.checked$2 = false;
        tp.selectionStart = 0;
        tp.selectionEnd = -1;
        tp.selectionDirection = "none";
        tp.select = eb$voidfunction;
    }

// these input types are the same as the enumerables in eb.h,
// and in the same order. Add to one when you add to the other.
    static allowableTypes = new Set ([
        "reset", "button", "image", "submit",
        "hidden", "text", "file",
        "radio", "checkbox",
        "date", "datetime", "datetime-local",
        "month", "week", "time", "email", "range",
        "search", "tel", "url", "number", "password",
    ]);

    get checked() { return this.checked$2; }
    set checked(v) {
        if(v !== false) v = true;
        if(v == this.checked$2) return; // no change
        this.checked$2 = v;
        // if it's radio and checked we need to uncheck the others.
        if(!v) return;
        if(this.type != "radio") return;
        let nn = this.name, e;
        if(!nn) return;
        if(this.form && (e = this.form[nn]) && Array.isArray(e)) {
            for(let i=0; i<e.length; ++i)
                if(e[i] != this) e[i].checked$2 = false;
            return;
        }
        // Try it another way.
        // This asumes all radio buttons are below the same parent,
        // which is not guaranteed
        if(this.parentNode && (e = this.parentNode.childNodes)) {
            for(let i=0; i<e.length; ++i)
                if(e[i].nodeName == "INPUT" && e[i].type == "radio" &&
                e[i].name == nn &&e[i] != this)
                    e[i].checked$2 = false;
            return;
        }
    }

    get type()
    {
        let t = this.getAttribute("type");
        if(!t || typeof t != "string") return "text";
        t = t.toLowerCase();
        if(HTMLInputElement.allowableTypes.has(t)) return t;
        alert3(`unknown input type ${t}`);
        // there are too many of these, I can't be sure,
        // I have to give you the benefit of the doubt, just return t.
        return t;
    }
    set type(v) { this.setAttribute("type", v);
                if(v.toLowerCase() == "checkbox" && !this.value) this.value = "on";
    }

    get readOnly() { return this.hasAttribute("readonly"); }
    set readOnly(v) { if(v === false) this.removeAttribute("readonly"); else this.setAttribute("readonly", ""); }
    get multiple() { return this.hasAttribute("multiple"); }
    set multiple(v) { if(v === false) this.removeAttribute("multiple"); else this.setAttribute("multiple", ""); }
    get disabled() { return this.hasAttribute("disabled"); }
    set disabled(v) { if(v === false) this.removeAttribute("disabled"); else this.setAttribute("disabled", ""); }
    get required() { return this.hasAttribute("required"); }
    set required(v) { if(v === false) this.removeAttribute("required"); else this.setAttribute("required", ""); }
    get value() { return this.val$ue ? this.val$ue : ""; }
    set value(h) { if(h) { this.val$ue = h; set_value(this, h); } }

/* HTMLElement has a click function, which dispatches the click event.
This class, Input, has a click function that displaces that one.
It dispatches the event, and then  performs the action of the input tag,
as though the user had clicked on this item.
This could be submitting a form, or deselecting the other radio buttons
if this is a radio button. */
    click()
    {
        if (this.disabled) return;
        // dispatch the click event, as HTMLElement would have done.
        let e = new PointerEvent("click",
            {bubbles: true, cancelable: true, composed: true, pointerId: -1});
        if(!this.dispatchEvent(e)) return;
        // click handlers did not say no - let's continue.
        let nn = this.nodeName, t = this.type;
        if(this.form && this.form.dom$class == "HTMLFormElement") {
            if(t == "submit") {
                e = new Event;
                e.initEvent("submit", true, true);
                if(this.dispatchEvent(e)) this.form.submit();
            }
            if(t == "reset") {
                e = new Event;
                e.initEvent("reset", true, true);
                if(this.dispatchEvent(e)) this.form.reset();
            }
        }
        if(t != "checkbox" && t != "radio") return;
        this.checked$2 = !this.checked$2;
        // if it's radio and checked we need to uncheck the others.
        if(!this.checked$2) return;
        if(t != "radio") return;
        if(!(nn = this.name)) return;
        if(this.form && (e = this.form[nn]) && Array.isArray(e)) {
            for(let i=0; i<e.length; ++i)
                if(e[i] != this) e[i].checked$2 = false;
        } else // try it another way
        if(this.parentNode && (e = this.parentNode.childNodes)) {
            for(let i=0; i<e.length; ++i)
                if(e[i].nodeName == "INPUT" && e[i].type == t &&
                e[i].name == nn &&e[i] != this) e[i].checked$2 = false;
        }
    }

// I don't know what this function does, something visual I think.
    setSelectionRange(s, e, dir)
    {
        if(typeof s == "number") this.selectionStart = s;
        if(typeof e == "number") this.selectionEnd = e;
        if(typeof dir == "string") this.selectionDirection = dir;
    }

    get placeholder()
    {
        let t = this.getAttribute("placeholder");
        let y = typeof t;
        return y == "string" || y == "number" ? t : "";
    }
    set placeholder(v) { this.setAttribute("placeholder", v); }

    get step()
    {
        let t = this.getAttribute("step");
        let y = typeof t;
        return y == "number" || y == "string" ? t : undefined;
    }
    set step(v) { this.setAttribute("step", v); }

    get minLength()
    {
        let t = this.getAttribute("minlength");
        let y = typeof t;
        return y == "number" || y == "string" ? t : undefined;
    }
    set minLength(v) { this.setAttribute("minlength", v); }

    get maxLength()
    {
        let t = this.getAttribute("maxlength");
        let y = typeof t;
        return y == "number" || y == "string" ? t : undefined;
    }
    set maxLength(v) { this.setAttribute("maxlength", v); }

    get size()
    {
        let t = this.getAttribute("size");
        let y = typeof t;
        return y == "number" || y == "string" ? t : undefined;
    }
    set size(v) { this.setAttribute("size", v); }

}
swdc(HTMLInputElement);

// <button>
class HTMLButtonElement extends HTMLElement
{
    constructor() { super(); }

    get type()
    {
        let t = this.getAttribute("type");
        // default is submit, acid test 59
        if(!t || typeof t != "string") return "submit";
        t = t.toLowerCase();
        if(t == "submit" || t == "reset" ||
        t == "button" || t == "menu") return t;
        alert3(`bad button type ${t}`);
        return "submit";
    }
    set type(v) { this.setAttribute("type", v);}

/* You can submit a form by a button, just like an input field type submit.
The whole button input overlap is confusing.
Use the same click function as the Input class. */
    static { this.prototype.click = HTMLInputElement.prototype.click; }
}
swdc(HTMLButtonElement);

// <textarea>
class HTMLTextAreaElement extends HTMLElement
{
    constructor() { super(); }
    get readOnly() { return this.hasAttribute("readonly"); }
    set readOnly(v) { if(v === false) this.removeAttribute("readonly"); else this.setAttribute("readonly", ""); }
    get required() { return this.hasAttribute("required"); }
    set required(v) { if(v === false) this.removeAttribute("required"); else this.setAttribute("required", ""); }
    get value() { return this.val$ue ? this.val$ue : ""; }
    set value(h) { if(h) { this.val$ue = h; set_value(this, h); } }
    get innerText() { return this.value }
    set innerText(v) { this.value = v }
    get type() { return "textarea"}
    get placeholder()
    {
        let t = this.getAttribute("placeholder");
        let y = typeof t;
        return y == "string" || y == "number" ? t : "";
    }
    set placeholder(v) { this.setAttribute("placeholder", v); }
}
swdc(HTMLTextAreaElement);

class HTMLSelectElement extends HTMLElement
{
    constructor()
    {
        super();
        this.selectedIndex = -1;
        this.options = [];
        this.selectedOptions = [];
        this.validity = new Validity;
        this.validity.owner = this;
    }

    get value() {
        const a = this.options;
        const n = this.selectedIndex;
        return (n < 0 || n >= a.length) ? "" : a[n].value;
    }

    get type() {
        return this.multiple ? "select-multiple" : "select-one";
    }
    get multiple() { return this.hasAttribute("multiple"); }
    set multiple(v) { if(v === false) this.removeAttribute("multiple"); else this.setAttribute("multiple", ""); }
    get disabled() { return this.hasAttribute("disabled"); }
    set disabled(v) { if(v === false) this.removeAttribute("disabled"); else this.setAttribute("disabled", ""); }
    get required() { return this.hasAttribute("required"); }
    set required(v) { if(v === false) this.removeAttribute("required"); else this.setAttribute("required", ""); }
    get size() {
        const t = this.getAttribute("size");
        if(typeof t == "number") return t;
        if(typeof t == "string" && t.match(/^\d+$/)) return parseInt(t);
        return 0;
    }
    set size(v) { this.setAttribute("size", v); }

// I have some wrappers here to manage some weird side effects.
    appendChild(c)
    {
        if(!c) return null;
        if(c.dom$class != "HTMLOptionElement")
            return Node.prototype.appendChild.call(this, c);
        if(c.defaultSelected) c.selected$2 = true;
        // add first, then select, so the setter can deselect the others.
        const was_selected = c.selected$2;
        c.selected$2 = false;
        // this append will perform the reindex, and rebuild options and selectedOptions
        Node.prototype.appendChild.call(this, c);
        // now select this one, possibly unselecting the others.
        if(was_selected) c.selected = true;
        return c;
    }

    insertBefore(c, item)
    {
        if(!c) return null;
        if(!item) return this.appendChild(c);
        if(c.dom$class != "HTMLOptionElement")
            return Node.prototype.insertBefore.call(this, c, item);
        // side effect; option is freed even if it can't reconnect
        c.remove();
        if(c.defaultSelected) c.selected$2 = true;
        // add first, then select, so the setter can deselect the others.
        const was_selected = c.selected;
        c.selected$2 = false;
        // this insert will perform the reindex, and rebuild options and selectedOptions
        Node.prototype.insertBefore.call(this, c, item);
        // now select this one, possibly unselecting the others.
        c.selected = was_selected;
        return c;
    }

    add(o, idx)
    {
        // have to turn the object Option into a proper node
        // with a corresponding tag in C.
        domLinkage('c', o, "option");
        const n = this.options.length;
        if(typeof idx != "number" || idx < 0 || idx > n) idx = n;
        if(idx == n) {
            this.appendChild(o);
        } else {
            // Determine the parent; we might be adding to an option group.
            const p = this.options[idx].parentNode;
            p.insertBefore(o, this.options[idx]);
        }
    }

    remove(idx)
    {
        const n = this.options.length;
        if(typeof idx == "number" && idx >= 0 && idx < n) {
            this.removeChild(this.options[idx]);
        }
    }

// A helper function for <option> coming from html.
// This is called from C as we parse the html and build the tree.
// It can be called from select or optgroup.
    option_from_html(o)
    {
        collection(this.childNodes).push(o);
        o.parentNode = this;
        let og = null; // option group
        let select = this;
        if(select.nodeName == "OPTGROUP") {
            og = select;
            while(select = select.parentNode) {
                if(select.nodeType != 1) return; // should never happen
                if(select.nodeName == "SELECT") break;
                if(select.nodeName == "DATALIST") break;
            }
            if(!select) return;
        }
        const is_dl = (select.nodeName == "DATALIST");
        select.options.push(o);
        if(o.selected && !is_dl) select.selectedOptions.push(o);
        o.form = select.form;
        mutFixup(this, 0, o, null);
    }
}
swdc(HTMLSelectElement);

// <datalist>
class HTMLDataListElement extends HTMLElement
{
    constructor() { super(); this.options = []; }
    static {
        const tp = this.prototype;
        tp.option_from_html = HTMLSelectElement.prototype.option_from_html;
    }
    get multiple() { return this.hasAttribute("multiple"); }
    set multiple(v) { if(v === false) this.removeAttribute("multiple"); else this.setAttribute("multiple", ""); }
}
swdc(HTMLDataListElement);

class HTMLOptGroupElement extends HTMLElement
{
    constructor() { super(); }
    get disabled() { return this.hasAttribute("disabled"); }
    set disabled(v) { if(v === false) this.removeAttribute("disabled"); else this.setAttribute("disabled", ""); }

    get label()
    {
        let t = this.getAttribute("label");
        if(t === null) t = "" // label was never defined
        if(t === undefined) t = "";
        return typeof t == "string" ? t : t.toString();
    }
    set label(v) { this.setAttribute("label", v)}

    static {
        const tp = this.prototype;
        tp.nodeName = tp.tagName = "OPTGROUP";
        tp.option_from_html = HTMLSelectElement.prototype.option_from_html;
    }
}
swdc(HTMLOptGroupElement);

class HTMLOptionElement extends HTMLElement
{
    constructor()
    {
        super();
        if (arguments.length > 0) this.text = arguments[0];
        if (arguments.length > 1) this.value = arguments[1];
    }

    get disabled() { return this.hasAttribute("disabled"); }
    set disabled(v) { if(v === false) this.removeAttribute("disabled"); else this.setAttribute("disabled", ""); }

    get label()
    {
        let t = this.getAttribute("label");
        if(t === null) t = "" // label was never defined
        if(t === undefined) t = "";
        return typeof t == "string" ? t : t.toString();
    }
    set label(v) { this.setAttribute("label", v)}

    static {
        const tp = this.prototype;
        tp.nodeName = tp.tagName = "OPTION";
        tp.text = tp.value = "";
        tp.selected$2 = false;
        tp.defaultSelected = false;
    }
    get selected() { return this.selected$2; }
    set selected(v)
    {
        if(v !== false) v = true;
        if(v == this.selected$2) return; // no change
        // if selected within a pick-one list, we need to unselect the others.
        // This is like checking a radio button, although simpler,
        // because this time we have an options array to key on.
        // We need to find the containing select, or we can't get started.
        // If we are in a datalist, then set and return.
        let sel = this.parentNode;
        while(sel) {
            if(sel.nodeType != 1) { this.selected$2 = v; return; }
            if(sel.nodeName == "DATALIST") { this.selected$2 = v; return; }
            if(sel.nodeName == "SELECT") break;
            sel = sel.parentNode;
        }
        if(!sel) { this.selected$2 = v; return; }
        // chrome doesn't let us deselect from a pick-one list.
        if(!sel.multiple && !v) return;
        this.selected$2 = v;
        if(!sel.multiple) {
            for(let c of sel.options)
                if(c != this) c.selected$2 = false;
        }
        selectReindex(sel);
    }
}
swdc(HTMLOptionElement);
window.Option = HTMLOptionElement; // alias

// <fieldset>
class HTMLFieldSetElement extends HTMLElement
{
    constructor() {
        super();
        this.elements = [];
        this.elements.toString = ()=>{ return '[object HTMLCollection]'}
    }
         checkValidity() { return true; }
         reportValidity() { return true; }
    get length() { return this.elements.length}

    static {
        const tp = this.prototype;
        tp.form = null;
        tp.type = "fieldset";
        tp.validationMessage = "";
        tp.willValidate = false;
        tp.reset = eb$formReset;
    }
}
swdc(HTMLFieldSetElement);

// <thead> <tbody> <tfoot>
class HTMLTableSectionElement extends HTMLElement
{
    constructor() { super(); this.rows = []; }

    insertRow(idx)
    {
        if(idx === undefined) idx = -1;
        if(typeof idx !== "number") return null;
        const t = this;
        const nrows = t.rows.length;
        if(idx < 0) idx = nrows;
        if(idx > nrows) return null;
        const r = document.createElement("tr");
        // called from table or section; if not table then it is a sectiont
        if(t.dom$class != "HTMLTableElement") {
            if(idx == nrows) t.appendChild(r);
            else t.insertBefore(r, t.rows[idx]);
            return r;
        }
        // That was the easy case - now add to a table.
        // Put this row in the same section as the next row.
        if(idx == nrows) {
            if(nrows) t.rows[nrows-1].parentNode.appendChild(r);
            else if(t.tBodies.length) t.tBodies[0].appendChild(r);
            else {
// No sections, what now? Chrome says to create a body.
            const b = document.createElement("tbody");
            b.appendChild(r);
            this.appendChild(b);
// Even if there was a footer, this body is appended after it,
// which seems oddly out of order, but that's what chrome does.
            }
        return r;
        }
        t.rows[idx].parentNode.insertBefore(r, t.rows[idx]);
        return r;
    }

    deleteRow(idx)
        {
        if(idx === undefined) idx = -1;
        if(typeof idx !== "number") return;
        const t = this;
        const nrows = t.rows.length;
        if(!nrows) return; // nothing to delete
        if(idx < 0) idx = nrows - 1;
        if(idx >= nrows) return;
        t.rows[idx].remove();
    }
}
swdc(HTMLTableSectionElement);

// <caption>
class HTMLTableCaptionElement extends HTMLElement
{
    constructor() { super(); this.rows = []; }
}
swdc(HTMLTableCaptionElement);

class HTMLTableElement extends HTMLElement
{
    constructor()
    {
        super();
        this.rows = [];
        this.tBodies = [];
    }

    static {
        const tp = this.prototype;
        tp.insertRow = HTMLTableSectionElement.prototype.insertRow;
        tp.deleteRow = HTMLTableSectionElement.prototype.deleteRow;
    }

    createCaption()
    {
        if(this.caption) return this.caption;
        const c = document.createElement("caption");
        return this.prepend$child(c);
    }

    deleteCaption()
    {
        if(this.caption) this.removeChild(this.caption);
    }

    createTHead()
    {
        if(this.tHead) return this.tHead;
        const c = document.createElement("thead");
        return this.prepend$child(c);
    }

    deleteTHead()
    {
        if(this.tHead) this.removeChild(this.tHead);
    }

    createTFoot()
    {
        if(this.tFoot) return this.tFoot;
        const c = document.createElement("tfoot");
        return this.insertBefore(c, this.caption);
    }

    deleteTFoot()
    {
        if(this.tFoot) this.removeChild(this.tFoot);
    }

}
swdc(HTMLTableElement);

class HTMLTableRowElement extends HTMLElement
{
    constructor() { super(); this.cells = []; }

    insertCell(idx)
    {
        if(idx === undefined) idx = -1;
        if(typeof idx !== "number") return null;
        const t = this;
        const n = t.childNodes.length;
        if(idx < 0) idx = n;
        if(idx > n) return null;
        const r = document.createElement("td");
        if(idx == n) t.appendChild(r);
        else t.insertBefore(r, t.childNodes[idx]);
        return r;
    }

    deleteCell(idx)
    {
        if(idx === undefined) idx = -1;
        if(typeof idx !== "number") return;
        const l = this.cells.length;
        if(!l) return; // nothing to delete
        if(idx < 0) idx = l - 1;
        if(idx >= l) return;
        this.cells[idx].remove();
    }
}
swdc(HTMLTableRowElement);

class HTMLTableCellElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLTableCellElement);

class HTMLStyleElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLStyleElement);

// <template>
class HTMLTemplateElement extends HTMLElement
{
    constructor() { super(); }

// calling upon content performs the magic.
    get content()
    {
        if(this.content$2) return this.content$2;
        const frag = document.createDocumentFragment();
        frag.ownerDocument = new Document;
        // need to set its location to "about:blank" but I don't know how to do that.
        // Lots of setters and getters involved in location, and the current window
        // and document, and new documents created, and we need to sort all this out.
        let c;
        while(c = this.firstChild)
            frag.appendChild(c);
        odp(this, "content$2", {value:frag});
        return frag;
    }
}
swdc(HTMLTemplateElement);

// <details>
class HTMLDetailsElement extends HTMLElement
{
    constructor() { super(); }
    get open() { return this.hasAttribute("open"); }
    set open(v) { if(v === false) this.removeAttribute("open"); else this.setAttribute("open", ""); }
}
swdc(HTMLDetailsElement);

// <slot> in a shadow root stands for the children of the host that ask for it.
class HTMLSlotElement extends HTMLElement
{
    constructor() { super(); }
    get name() { return this.getAttribute("name") || ""; }
    set name(v) { this.setAttribute("name", v); }
    assignedNodes(o)
    {
        let a = [];
        const root = this.getRootNode();
        const host = root && root.eb$shadowNode;
        // if two slots have the same name, the first one gets the nodes
        if(host && mw$.eb$slotfor(root, this.name) === this)
            for(const c of host.childNodes) {
                if(c.nodeType == 1 ? (c.getAttribute("slot") || "") == this.name :
                c.nodeType == 3 && !this.name) a.push(c);
            }
        // with nothing assigned, flatten gives the slot's own fallback content
        if(!a.length && typeof o == "object" && o && o.flatten)
            a = Array.from(this.childNodes);
        return a;
    }
    assignedElements(o) { return this.assignedNodes(o).filter((n) => n.nodeType == 1); }
    assign() { }
}
swdc(HTMLSlotElement);
// <dialog>
class HTMLDialogElement extends HTMLElement
{
    #modal = false;
    constructor() { super(); this.returnValue = ""; }
    get open() { return this.hasAttribute("open"); }
    set open(v) { if(v === false) this.removeAttribute("open"); else this.setAttribute("open", ""); }
    show() { if(!this.open) this.open = true, this.#modal = false; }
    showModal()
    {
        if(this.open && this.#modal) return;
        if(this.open) throw new DOMException("The dialog is already open as a non-modal dialog.", "InvalidStateError");
        if(!this.isConnected) throw new DOMException("The element is not in a Document.", "InvalidStateError");
        this.open = true, this.#modal = true;
    }
    close(v)
    {
        if(!this.open) return;
        if(v !== undefined) this.returnValue = "" + v;
        this.open = false, this.#modal = false;
        // our events bubble unless told otherwise; this one does not
        setTimeout(() => this.dispatchEvent(new Event("close", {bubbles: false, cancelable: false})), 0);
    }
    requestClose(v) { this.close(v); }
}
swdc(HTMLDialogElement);

// the slot, in the parent's open shadow root, that this element lands in
odp(Element.prototype, "assignedSlot", {get() {
    const p = this.parentNode;
    const root = p && p.shadowRoot;
    return root ? mw$.eb$slotfor(root, this.getAttribute("slot") || "") : null;
}, configurable: true});

// <object>
class HTMLObjectElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLObjectElement);

/* Which element is at this point? edbrowse has no layout, and cannot say.
The one thing it knows is the element that the user last activated,
so that is the answer, if there is one, else the body, which covers the page. */
function elementsFromPoint(x, y)
{
    const a = [];
    if (!(x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight))
        return a;
    let t = this.eb$pointed;
    if (!t || !t.isConnected) t = this.nodeType == 9 ? this.body : null;
    for (; t && t.nodeType == 1 && !t.eb$shadowNode; t = t.parentNode)
        a.push(t);
    return a;
}
function elementFromPoint(x, y)
{
    const a = elementsFromPoint.call(this, x, y);
    return a.length ? a[0] : null;
}
Document.prototype.elementFromPoint = elementFromPoint;
Document.prototype.elementsFromPoint = elementsFromPoint;

class ShadowRoot extends HTMLElement
{
    constructor() { super(); this.styleSheets = []; }
    static {
        const tp = this.prototype;
        tp.getElementById = mw$.getElementById
        tp.elementFromPoint = elementFromPoint;
        tp.elementsFromPoint = elementsFromPoint;
    }
    get host() { return this.eb$shadowNode; }

    // to build css structures within the shadowRoot
    cssGather1() { mw$.cssGather(this); }
    makeSheets1(all) { mw$.makeSheets(this, all); }
}
swdc(ShadowRoot);

// use by the css system and the dataset system
function camelCase(t) {
    return t.replace(/-[a-zA-Z]/g, function(f){return f[1].toUpperCase()});
}
function dataCamel(t) { return camelCase(t.replace(/^data-/,"")); }
function uncamelCase(t) {
    return t.replace(/([a-z])([A-Z])/g, function(f,a,b){return a+'-'+b.toLowerCase()});
}

// The css style declaration - complicated by all the default values,
// and the plethora of shorthand properties that we must expand.
class CSSStyleDeclaration extends HTMLElement
{
    constructor()
    {
        super();
        odp(this, "style$2", {value:this});
        odp(this, "element", {value:null, writable:true});
        odp(this, "length", {value:0, writable:true});
    }

    static {
        // valid css properties, in an array and in a hash for rapid validation
        this.validList = cssAllowable();
        this.validHash = {};
        this.validList.forEach(k=>this.validHash[k] = true);

        const tp = this.prototype;
        odp(tp, "parentRule", {value: null, writeable: true});

/* This list has to match with the composite getters setters below,
or things will blow up. We could move this code down past all the composite
setters, then use natok to see what was in the prototype,
then we wouldn't need this parallel list. */
        const expand_list = [
          "margin", "scrollMargin", "padding", "scrollPadding",
          "borderRadius", "webkitBorderRadius", "border",
          "borderWidth", "borderColor", "borderStyle", "borderImage",
          "background", "font", "inset", "textDecoration",
          "borderInline", "borderInlineStart", "borderInlineEnd",
          "borderBlock", "borderBlockStart", "borderBlockEnd",
          "borderTop", "borderRight", "borderBottom", "borderLeft",
          "webkitBorderBefore", "webkitBorderAfter",
          "webkitBorderStart", "webkitBorderEnd",
          "borderInlineWidth", "borderInlineStyle", "borderInlineColor",
          "borderBlockWidth", "borderBlockStyle", "borderBlockColor",
          "paddingBlock", "paddingInline",
          "marginBlock", "marginInline",
          "scrollMarginBlock", "scrollMarginInline",
          "scrollPaddingBlock", "scrollPaddingInline",
          "insetBlock", "insetInline",
          "gridColumn", "gridRow", "interestDelay",
        ];
// Create hundreds of geters and setters, one for each css property.
// It's only done on class prototype, not on each style element on each node.
        for (let k of this.validList) {
            // we can't tromp on top of a composite setter
            if(expand_list.includes(k)) continue;
            // nor can we quash the magic float
            if(k == "float") continue;
            odp(tp, k, {get: function() { return this.intelligentGet(`${k}`)},
            set: function(h) { this.intelligentSet(`${k}`, h)}});
        }
    }

// several helper functions for css composite properties,
// like margin splitting off into marginTop marginRight marginBottom marginLeft
    static aroundGet0(a, b, c, d) {
        if(b != d) return `${a} ${b} ${c} ${d}`;
        if(a != c) return `${a} ${b} ${c}`;
        return a == b ? a : `${a} ${b}`;
    };

    static aroundGet1(s, pre, post) {
        const a = s[pre + "Top" + post];
        const b = s[pre + "Right" + post];
        const c = s[pre + "Bottom" + post];
        const d = s[pre + "Left" + post];
        return CSSStyleDeclaration.aroundGet0(a, b, c, d);
    };

    static aroundGet2(s, pre, post) {
        const a = s[pre + "TopLeft" + post];
        const b = s[pre + "TopRight" + post];
        const c = s[pre + "BottomRight" + post];
        const d = s[pre + "BottomLeft" + post];
        return CSSStyleDeclaration.aroundGet0(a, b, c, d);
    };

    static aroundSet0(s, p1, p2, p3, p4, h) {
        const t = typeof h;
        if(t == "number") h += '';
        else if(t != "string") return; // bizarre type, don't do anything
        h = h.trim();
        if(h === "") {
            // don't just delete, use removeProperty so we can have the side effects
            // setting to "" has the same effect
            s[p1] = s[p2] = s[p3] = s[p4] = "";
            return;
        }
        h = h.split(/\s+/);
        const l = h.length;
        if(l == 1) {
    // = is right precedence, so this assigns properties right to left, which is
    // the order we want, as per tests/style-shorthand.html.
            s[p4] = s[p3] = s[p2] = s[p1] = h[0];
        } else if(l == 2) {
            s[p1] = h[0];
            s[p2] = h[1];
            s[p3] = h[0];
            s[p4] = h[1];
        } else if(l == 3) {
            s[p1] = h[0];
            s[p2] = h[1];
            s[p3] = h[2];
            s[p4] = h[1];
        } else {
            s[p1] = h[0];
            s[p2] = h[1];
            s[p3] = h[2];
            s[p4] = h[3];
        }
    };

    static aroundSet1(s, pre, post, h) {
        CSSStyleDeclaration.aroundSet0(s, pre+"Top"+post, pre+"Right"+post, pre+"Bottom"+post, pre+"Left"+post, h);
    };

    static aroundSet2(s, pre, post, h) {
        CSSStyleDeclaration.aroundSet0(s, pre+"TopLeft"+post, pre+"TopRight"+post, pre+"BottomRight"+post, pre+"BottomLeft"+post, h);
    };

    static wscGet(s, pre) {
        const a = s[pre + "Width"];
        const b = s[pre + "Style"];
        const c = s[pre + "Color"];
        return `${a} ${b} ${c}`;
    };

    static wscSet(s, pre, h) {
        h = CSSStyleDeclaration.splitWithQuotes(h);
        if(h == null) return;
        if(h.length == 0) {
            s[pre + "Width"] = s[pre + "Style"] = s[pre + "Color"] = "";
            return;
        }
        s[pre + "Width"] = h[0];
        s[pre + "Style"] = h[1] ? h[1] : "none";
        s[pre + "Color"] =  h[2] ? h[2] : "black";
    };

// start end
    static seGet(s, pre, post)  {
        const a = s[pre + "Start" + post];
        const b = s[pre + "End" + post];
        return a == b ? a : (a + ' ' + b);
    };

    static seSet(s, pre, post, h) {
        const p1 = pre + "Start" + post;
        const p2 = pre + "End" + post;
        h = CSSStyleDeclaration.splitWithQuotes(h);
        if(h == null) return;
        const l = h.length;
        if(!l) {
            s[p1] = s[p2] = "";
        } else if(l == 1) {
            s[p2] = s[p1] = h[0];
        } else {
            s[p1] = h[0], s[p2] = h[1];
        }
    };

    static splitWithQuotes(h) {
        const t = typeof h;
        if(t == "number") h = h + '';
        else if(t != "string") return null;
        h = h.trim();
        if(h == "") return [];
        const a = h.split(/\s+/);
        if(a.length == 0) return a;
    // step through and watch for " or rgb(x, y, z)
        let j = 0, k;
        while(j < a.length) {
            if(a[j].substr(0, 1) == '"') {
                for(k = j+1; k < a.length; ++k)
                    if(a[k].indexOf('"') >= 0) break;
                if(k == a.length) { ++j; continue; } // should never happen
                let s = a.slice(j, k+1).join(' ');
                a.splice(j, k+1-j, s);
                ++j;
                continue;
            }
            if(a[j].substr(0, 4) == 'rgb(') {
                for(k = j+1; k < a.length; ++k)
                    if(a[k].indexOf(')') >= 0) break;
                if(k == a.length) { ++j; continue; } // should never happen
                let s = a.slice(j, k+1).join(' ');
                a.splice(j, k+1-j, s);
                ++j;
                continue;
            }
            ++j;
        }
        return a;
    };

// around: top right bottom left
    get margin() { return CSSStyleDeclaration.aroundGet1(this, "margin", ""); }
    set margin(h) { CSSStyleDeclaration.aroundSet1(this, "margin", "", h); }
    get scrollMargin() { return CSSStyleDeclaration.aroundGet1(this, "scrollMargin", ""); }
    set scrollMargin(h) { CSSStyleDeclaration.aroundSet1(this, "scrollMargin", "", h); }
    get padding() { return CSSStyleDeclaration.aroundGet1(this, "padding", ""); }
    set padding(h) { CSSStyleDeclaration.aroundSet1(this, "padding", "", h); }
    get scrollPadding() { return CSSStyleDeclaration.aroundGet1(this, "scrollPadding", ""); }
    set scrollPadding(h) { CSSStyleDeclaration.aroundSet1(this, "scrollPadding", "", h); }
    get borderRadius() { return CSSStyleDeclaration.aroundGet2(this, "border", "Radius"); }
    set borderRadius(h) { CSSStyleDeclaration.aroundSet2(this, "border", "Radius", h); }
    get webkitBorderRadius() { return CSSStyleDeclaration.aroundGet2(this, "webkitBorder", "Radius"); }
    set webkitBorderRadius(h) { CSSStyleDeclaration.aroundSet2(this, "webkitBorder", "Radius", h); }
    get borderWidth() { return CSSStyleDeclaration.aroundGet1(this, "border", "Width"); }
    set borderWidth(h) { CSSStyleDeclaration.aroundSet1(this, "border", "Width", h); }
    get borderColor() { return CSSStyleDeclaration.aroundGet1(this, "border", "Color"); }
    set borderColor(h) { CSSStyleDeclaration.aroundSet1(this, "border", "Color", h); }
    get borderStyle() { return CSSStyleDeclaration.aroundGet1(this, "border", "Style"); }
    set borderStyle(h) { CSSStyleDeclaration.aroundSet1(this, "border", "Style", h); }

                // width style color
    get borderInline() { return CSSStyleDeclaration.wscGet(this, "borderInline"); }
    set borderInline(h) { CSSStyleDeclaration.wscSet(this, "borderInline", h); }
    get borderInlineStart() { return CSSStyleDeclaration.wscGet(this, "borderInlineStart"); }
    set borderInlineStart(h) { CSSStyleDeclaration.wscSet(this, "borderInlineStart", h); }
    get borderInlineEnd() { return CSSStyleDeclaration.wscGet(this, "borderInlineEnd"); }
    set borderInlineEnd(h) { CSSStyleDeclaration.wscSet(this, "borderInlineEnd", h); }
    get borderBlock() { return CSSStyleDeclaration.wscGet(this, "borderBlock"); }
    set borderBlock(h) { CSSStyleDeclaration.wscSet(this, "borderBlock", h); }
    get borderBlockStart() { return CSSStyleDeclaration.wscGet(this, "borderBlockStart"); }
    set borderBlockStart(h) { CSSStyleDeclaration.wscSet(this, "borderBlockStart", h); }
    get borderBlockEnd() { return CSSStyleDeclaration.wscGet(this, "borderBlockEnd"); }
    set borderBlockEnd(h) { CSSStyleDeclaration.wscSet(this, "borderBlockEnd", h); }
    get borderTop() { return CSSStyleDeclaration.wscGet(this, "borderTop"); }
    set borderTop(h) { CSSStyleDeclaration.wscSet(this, "borderTop", h); }
    get borderRight() { return CSSStyleDeclaration.wscGet(this, "borderRight"); }
    set borderRight(h) { CSSStyleDeclaration.wscSet(this, "borderRight", h); }
    get borderBottom() { return CSSStyleDeclaration.wscGet(this, "borderBottom"); }
    set borderBottom(h) { CSSStyleDeclaration.wscSet(this, "borderBottom", h); }
    get borderLeft() { return CSSStyleDeclaration.wscGet(this, "borderLeft"); }
    set borderLeft(h) { CSSStyleDeclaration.wscSet(this, "borderLeft", h); }
    get webkitBorderBefore() { return CSSStyleDeclaration.wscGet(this, "webkitBorderBefore"); }
    set webkitBorderBefore(h) { CSSStyleDeclaration.wscSet(this, "webkitBorderBefore", h); }
    get webkitBorderAfter() { return CSSStyleDeclaration.wscGet(this, "webkitBorderAfter"); }
    set webkitBorderAfter(h) { CSSStyleDeclaration.wscSet(this, "webkitBorderAfter", h); }
    get webkitBorderStart() { return CSSStyleDeclaration.wscGet(this, "webkitBorderStart"); }
    set webkitBorderStart(h) { CSSStyleDeclaration.wscSet(this, "webkitBorderStart", h); }
    get webkitBorderEnd() { return CSSStyleDeclaration.wscGet(this, "webkitBorderEnd"); }
    set webkitBorderEnd(h) { CSSStyleDeclaration.wscSet(this, "webkitBorderEnd", h); }

// start end
    get borderInlineWidth() { return CSSStyleDeclaration.seGet(this, "borderInline", "Width"); }
    set borderInlineWidth(h) { CSSStyleDeclaration.seSet(this, "borderInline", "Width", h); }
    get borderInlineStyle() { return CSSStyleDeclaration.seGet(this, "borderInline", "Style"); }
    set borderInlineStyle(h) { CSSStyleDeclaration.seSet(this, "borderInline", "Style", h); }
    get borderInlineColor() { return CSSStyleDeclaration.seGet(this, "borderInline", "Color"); }
    set borderInlineColor(h) { CSSStyleDeclaration.seSet(this, "borderInline", "Color", h); }
    get borderBlockWidth() { return CSSStyleDeclaration.seGet(this, "borderBlock", "Width"); }
    set borderBlockWidth(h) { CSSStyleDeclaration.seSet(this, "borderBlock", "Width", h); }
    get borderBlockStyle() { return CSSStyleDeclaration.seGet(this, "borderBlock", "Style"); }
    set borderBlockStyle(h) { CSSStyleDeclaration.seSet(this, "borderBlock", "Style", h); }
    get borderBlockColor() { return CSSStyleDeclaration.seGet(this, "borderBlock", "Color"); }
    set borderBlockColor(h) { CSSStyleDeclaration.seSet(this, "borderBlock", "Color", h); }
    get paddingBlock() { return CSSStyleDeclaration.seGet(this, "paddingBlock", ""); }
    set paddingBlock(h) { CSSStyleDeclaration.seSet(this, "paddingBlock", "", h); }
    get paddingInline() { return CSSStyleDeclaration.seGet(this, "paddingInline", ""); }
    set paddingInline(h) { CSSStyleDeclaration.seSet(this, "paddingInline", "", h); }
    get marginBlock() { return CSSStyleDeclaration.seGet(this, "marginBlock", ""); }
    set marginBlock(h) { CSSStyleDeclaration.seSet(this, "marginBlock", "", h); }
    get marginInline() { return CSSStyleDeclaration.seGet(this, "marginInline", ""); }
    set marginInline(h) { CSSStyleDeclaration.seSet(this, "marginInline", "", h); }
    get scrollPaddingBlock() { return CSSStyleDeclaration.seGet(this, "scrollPaddingBlock", ""); }
    set scrollPaddingBlock(h) { CSSStyleDeclaration.seSet(this, "scrollPaddingBlock", "", h); }
    get scrollPaddingInline() { return CSSStyleDeclaration.seGet(this, "scrollPaddingInline", ""); }
    set scrollPaddingInline(h) { CSSStyleDeclaration.seSet(this, "scrollPaddingInline", "", h); }
    get scrollMarginBlock() { return CSSStyleDeclaration.seGet(this, "scrollMarginBlock", ""); }
    set scrollMarginBlock(h) { CSSStyleDeclaration.seSet(this, "scrollMarginBlock", "", h); }
    get scrollMarginInline() { return CSSStyleDeclaration.seGet(this, "scrollMarginInline", ""); }
    set scrollMarginInline(h) { CSSStyleDeclaration.seSet(this, "scrollMarginInline", "", h); }
    get insetBlock() { return CSSStyleDeclaration.seGet(this, "insetBlock", ""); }
    set insetBlock(h) { CSSStyleDeclaration.seSet(this, "insetBlock", "", h); }
    get insetInline() { return CSSStyleDeclaration.seGet(this, "insetInline", ""); }
    set insetInline(h) { CSSStyleDeclaration.seSet(this, "insetInline", "", h); }
    get gridColumn() { return CSSStyleDeclaration.seGet(this, "gridColumn", ""); }
    set gridColumn(h) { CSSStyleDeclaration.seSet(this, "gridColumn", "", h); }
    get gridRow() { return CSSStyleDeclaration.seGet(this, "gridRow", ""); }
    set gridRow(h) { CSSStyleDeclaration.seSet(this, "gridRow", "", h); }
    get interestDelay() { return CSSStyleDeclaration.seGet(this, "interestDelay", ""); }
    set interestDelay(h) { CSSStyleDeclaration.seSet(this, "interestDelay", "", h); }

// composite properties that don't follow any of the above patterns

    get background() {
        return `${this.backgroundcolor} ${this.backgroundImage} ${this.backgroundRepeat} ${this.backgroundPosition}`;
    }

    set backgroundh(h) {
        h = CSSStyleDeclaration.splitWithQuotes(h);
        if(h == null) return;
        const l = h.length;
        if(!l) {
            this.backgroundColor = this.backgroundImage = this.backgroundRepeat = this.backgroundPosition = "";
            return;
        }
        this.backgroundColor = h[0] ? h[0] : "white";
        if(l > 1) this.backgroundImage = h[1] ? h[1] : "none";
        if(l > 2) this.backgroundRepeat = h[2] ? h[2] : "repeat";
        if(l > 3) this.backgroundPosition = h[3] ? h[3] : "0% 0%";
    }

    get font() { return this.fontSize + ' ' + this.fontFamily; }

    set font(h) {
        h = CSSStyleDeclaration.splitWithQuotes(h);
        if(h == null) return;
        const l = h.length;
        if(!l) {
    s.fontStyle =  s.fontWeight =  s.fontSize =  s.lineHeight =  s.fontFamily =  s.fontVariant =  s.fontSizeAdjust =  s.fontStretch = "";
            return;
        }
    // in chrome I only got l == 2 to work
        if(l >= 2) {
            this.fontSize = h[0];
            this.fontFamily = h[1];
        }
    /*
        if(l >= 3) {
            let parts = h[2].split('/');
            this.fontSize = parts[0];
            if(parts.length >= 2) this.lineHeight = parts[1];
        }
    */
    // setting font spins off 19 other properties, besides size and family.
    // They obtain their defaults unless l > 2 in ways I don't understand.
    }

    get border() {
    return `${this.borderWidth} ${this.borderStyle} ${this.borderColor} ${this.borderImage}`
    }

    set border(h) {
        h = CSSStyleDeclaration.splitWithQuotes(h);
        if(h == null) return;
        const l = h.length;
        if(!l) {
            this.borderWidth = this.borderStyle = this.borderColor = this.borderImage = "";
            return;
        }
    this.borderWidth = h[0] ? h[0] : "0px";
    this.borderStyle = h[1] ? h[1] : "none";
    this.borderColor =  h[2] ? h[2] : "black";
    this.borderImage =  h[3] ? h[3] : "none";
    }

    get borderImage() {
        return `${this.borderImageSource} ${this.borderImageSlice} ${this.borderImageWidth} ${this.borderImageOutset} ${this.borderImageRepeat}`
    }

    set borderImage(h) {
        h = CSSStyleDeclaration.splitWithQuotes(h);
        if(h == null) return;
        const l = h.length;
        if(!l) {
            this.borderImageSource = this.borderImageSlice = this.borderImageWidth = this.borderImageOutset = this.borderImageRepeat = "";
            return;
        }
        this.borderImageSource = h[0] ? h[0] : "none";
        this.borderImageSlice = h[1] ? h[1] : "100%";
        this.borderImageWidth =  h[2] ? h[2] : "0px";
        this.borderImageOutset =  h[3] ? h[3] : "0";
        this.borderImageRepeat =  h[4] ? h[4] : "stretch";
    }

        // top right bottom left are lower case here, can't use Around1
    get inset() {
        return CSSStyleDeclaration.around0(this.top, this.right, this.bottom, this.left);
    }

    set inset(h) {
        h = CSSStyleDeclaration.splitWithQuotes(h);
        if(h == null) return;
        const l = h.length;
        if(l == 1) {
            this.left = this.bottom = this.right = this.top = h[0];
            return;
        }
        if(l == 2) {
            this.top = this.bottom = h[0];
            this.left = this.right = h[1];
            return;
        }
        if(l == 3) {
            this.top = h[0];
            this.left = this.right = h[1];
            this.bottom = h[2];
            return;
        }
        if(l >= 4) {
            this.top = h[0];
            this.right = h[1];
            this.bottom = h[2];
            this.left = h[3];
            return;
        }
    }

    get textDecoration() {
        return `${this.textDecorationLine} ${this.textDecorationColor} ${this.textDecorationStyle} ${this.textDecorationThickness}`
    }

    set textDecoration(h) {
        h = CSSStyleDeclaration.splitWithQuotes(h);
        if(h == null) return;
        const l = h.length;
        if(!l) {
            s.textDecorationLine = s.textDecorationColor = s.textDecorationStyle = s.textDecorationThickness = "";
            return;
        }
        this.textDecorationLine = h[0];
        this.textDecorationColor = h[1] ? h[1] : "black";
        this.textDecorationStyle =  h[2] ? h[2] : "solid";
        this.textDecorationThickness =  h[3] ? h[3] : "auto";
    }

    *[Symbol.iterator]() {
        for(let i = 0; i < this.length; ++i)
            yield this[i];
    }

    toString() { return "style object" };

    // sheet on demand
    get sheet() {
        if(!this.sheet$2) this.sheet$2 = new CSSStyleSheet;
        return this.sheet$2;
    }

    // acid test 45 says float turns into cssFloat, and back again.
    // Mozart would call it the magic float.
    set float(v) { this.cssFloat = v; }

/* intelligent get and set. This is used for every css property that is
not composite. p is the property and p$2 is its shadow.
The user will never know about p$2.
The setter has the intelligence to assign an index to the property,
link that property through the index, and increment the length.
This follows the pattern of NamedNodeMap, although there are no
intermediate Attr objects here.
No need to validate p here, we wouldn't even be here if p wasn't valid.
p is known to be one of the properties in mw$.css.validList.
If you delete the property directly, everything is screwed up,
but that's the same as NamedNodeMap or DOMTokenList, so hopefully nobody
will ever do that! Use removeProperty like you're suppose to. */

    intelligentGet(p) {
        const p2 = p + "$2";
        return this[p2] ? this[p2] : "";
    }

    intelligentSet(p, h) {
        const t = typeof h;
        if(t == "number") h += '';
        else if(t != "string") return; // bizarre type, don't do anything
        h = h.trim();
// set to "" is same as delete
        if(h === "") { this.removeProperty(uncamelCase(p)); return; }
        const p2 = p + "$2";
        if(this[p2] !== undefined) { // already there
            this[p2] = h;
            return;
        }
        // don't want these to be enumerable, nobody should see them.
        odp(this, p2, {value: h, writable: true, configurable: true});
            this[this.length++] = uncamelCase(p);
    }

    item(n)
    {
        n = itemArgToIndex(n, this.length);
        return n >= 0 ? this[n] : "";
    }

    getPropertyValue(p) {
        p = camelCase(p);
        if(!CSSStyleDeclaration.validHash[p] && p.substr(0, 1) != '-') return "";
        // getter should convert this to "" if not defined
        return this[p];
    }

    setProperty(p, v, prv)
    {
        p = camelCase(p);
        if(!CSSStyleDeclaration.validHash[p] && p.substr(0, 1) != '-') return;
        this[p] = v; // with all its side effects
        if(typeof prv == "string") prv = prv.toLowerCase();
        const pri = p + "$pri";
        odp(this, pri, {
            value: (prv === "important"),
            writable: true, configurable: true});
    }

    getPropertyPriority(p)
    {
        p = camelCase(p);
        if(!CSSStyleDeclaration.validHash[p] && p.substr(0, 1) != '-') return "";
        const pri = p + "$pri";
        return this[pri] ? "important" : "";
    }

    removeProperty(p)
    {
        const p1 = camelCase(p);
        if(!CSSStyleDeclaration.validHash[p1] && p.substr(0, 1) != '-') return;
        const p2 = p1 + "$2";
        if(this[p2] === undefined) return; // not there
        delete this[p2];
        delete this[p1+"$$scy"];
        delete this[p1+"$$pri"];
        // have to find it in the array and roll our own splice
        let found = false, i;
        for(i = 0; i < this.length; ++i) {
            if(this[i] == p) found = true;
            if(found && i < this.length - 1) this[i] = this[i+1];
        }
        if(found) // should always be found
            delete this[--this.length];
    }

    get cssText()
    {
        let s = "";
        for (let k = 0; k < this.length; ++k) {
            let p = this[k];
            let l = this[camelCase(p)];
            // weirdness from acid 45
            if (p === "css-float") p = "float";
            if (l.match(/[ \t;"'{}]/)) {
                if (!l.match(/"/)) l = '"' + l + '"';
                else if (!l.match(/'/)) l = "'" + l + "'";
                else {
                    alert3(`cssText unrepresentable ${p}: ${l}`);
                    l = "none";
                }
            }
            if (s.length) s += ' ';
            s = s + p + ': ' + l + ';';
        }
        return s;
    }

    set cssText(h)
    {
        window.soj$ = this;
        eb$cssText.call(this, h);
        delete window.soj$;
    }
}
swdc(CSSStyleDeclaration);

// getComputedStyle returns a CSSStyleDeclaration object, so you want to be
// familiar with the above class and it's weird side effects.
// parameters: e is the node and pe is the pseudoelement
this.getComputedStyle = function(e,pe) {
// chrome blows up if the parameters are not proper.  edbrowse is more permissive.
    if(typeof pe != "string") pe = 0;
    else if(pe.match(/^\s*$/)) pe = 0;
    else if(pe.match(/:before$/)) pe = 1;
    else if(pe.match(/:after$/)) pe = 2;
    else { alert3("getComputedStyle pseudoelement " + pe + " is invalid"); pe = 0; }
    if(!e || e.nodeType != 1) return new CSSStyleDeclaration;

/*********************************************************************
Some sites call getComputedStyle on the same node over and over again.
Can we remember the previous call and just return the same style object?
Can we know that nothing has changed in between the two calls?
I can track when the tree changes, and even the class and id attributes,
but what about other attributes?
The answer is, no, there is no practical way to do that.
Any attribute on any node anywhere in the tree can change which selectors
match this particular node, or even the nodes up the line.
So we have to grunt along and perform the calculations every time.
One thing we can do is confirm that the css selectors and rules haven't changed.
If those haven't changed then we don't have to rebuild the css C structures again.
That test is coming up below, but first, let's see if the node
is even rooted. If not, then there's nothing to do.
I could call isRooted2(), and that would give me the answer,
but I need the chain of nodes up to the top,
so I may as well replicate that logic here.
*********************************************************************/

    let w = null, t = e, chain = [];
    while(t) {
        if(t.nodeType != 1) break;
        if(t.nodeName == "TEMPLATE") break;
        chain.splice(0, 0, t);
        if(t.nodeName == "HTML") { w = t.eb$win; break; }
        t = t.eb$shadowNode ? t.eb$shadowNode : t.parentNode;
    }

    if(!w) return new CSSStyleDeclaration; // not rooted

/*********************************************************************
What if js has added or removed style objects from the tree?
Maybe the selectors and rules are different from when they were first compiled.
Does this ever happen? It does in acid test 33.
Does it happen in the real world? Probably.
This recheck is awkward when the css has @import which pulls in another
css file, and now we have to fetch that file on every call to getComputedStyle.
The imported css file could be fetched 100 times just to load the page.
I get around this by the shortcache feature in css.c. I remember
the imported css file and don't fetch it again, not even a head request.
If the css has changed in any way, I recompile the descriptors.
Any information we might have saved about nodes and descriptors,
such as keys for the selectors, must be recalculated.
*********************************************************************/

    mw$.cssGather(w);

/*********************************************************************
The style of a node inherits from the nodes above. The only algorithm
That works is computing the style of each node, from document down to e.
If this reminds you of the capture phase of dispatchEvent, well, it should.
This is computationally intensive. I hope it isn't done very often.
The variable "above" is the style from above, from which we inherit.
It starts out null at the top.
I assume almost every property inherits.
Most things inherit directly, copy from above, unless the
property is set here.
At least one property is cumulative, fontSize.
If body is 15px, and div is 2em, and p below div is 2em,
them p is 60px. Such properties are rare, I hope.
When cascading downward, I look at the side properties, that end in $2.
No need to vector through all those getters and setters.
I query the properties extant in above, rather than all 700 properties.
Even if there are 2,000 css rules, they typically set just a few properties
on any given node. It's faster to look at those.
They aren't enumerable, so I have to use natok() to find them.
*********************************************************************/

    let above = null, shadow = null, s;
    for(t of chain) {
        const bottom = (t == e);
        if(bottom) {
// I'll create the object from the window that contains the node,
// which may not be the current window.
// If the node is in another frame, I'm using the css rules from that frame,
// so may as well create the object in that frame. If it matters at all.
            s = new w.CSSStyleDeclaration;
            s.element = e;
        } else {
            // This is more efficient than invoking all those constructors
            s = Object.create(CSSStyleDeclaration.prototype);
        }
        if(t.eb$shadowNode) { // new shadow root
            shadow = t;
            mw$.cssGather(t);
        }

        window.soj$ = s;
        mw$.cssApply(shadow ? -shadow.eb$seqno : w.eb$ctx, t, pe);
        delete window.soj$;

// If js sets a style property, or if it is set by style= in the html tag,
// that carries across, and it takes precedence.
// These should all be singleton properties, not composites.

        if(bottom && e.style$2) {
            for(let p of e.style) {
                p = camelCase(p);
                s[p] = e.style[p];
            }
        }

        if(above) { // inherit from above
            for(const p of natok(above)) {
                if(p.substr(-2) != "$2") continue;
                const p2 = p.substr(p, p.length - 2);
                // make sure we aren't snookered by foo$2
                if(!CSSStyleDeclaration.validHash[p2]) continue;
                if(s[p]) continue; // set in the current node
                s[p] = above[p]; // inherit
            }
        }

        if(s.fontSize) {
            let ppc = 16; // previous pixel count
            const pfs = above ?above.fontSize : ""; // previous font size
            if(/^\d+px$/.test(pfs))
                ppc = parseInt(pfs, 10);
// many conversions are possible here
            if(/^\d+%$/.test(s.fontSize))
                s.fontSize = Math.trunc(parseInt(s.fontSize, 10) * ppc / 100) + "px";
            else if(/^[0-9.]+em$/.test(s.fontSize))
                s.fontSize = Math.trunc(parseFloat(s.fontSize) * ppc) + "px";
        }

        above = s;
    }

/* textTransform is the only default style conversion that acid3 tests for,
in acid test 46, but there are hundreds of them. They apply only
in the bottom node, the node that was passed to getComputedStyle.
We have fallen out of the loop, so s is now the style for the bottom node. */

    for(let k of [
      "anchorName", "anchorScope",
      "animation", "animationFillMode", "animationName", "animationTrigger",
      "appRegion", "appearance",
      "backdropFilter", "backgroundImage",
      "borderBlockEndStyle", "borderBlockStartStyle",
      "borderBottomStyle",
      "borderImageSource",
      "borderInlineEndStyle", "borderInlineStartStyle",
      "borderLeftStyle", "borderRightStyle", "borderTopStyle",
      "boxShadow",
      "clear", "clipPath",
      "columnRuleStyle", "columnSpan",
      "contain", "containIntrinsicBlockSize", "containIntrinsicHeight",
      "containIntrinsicInlineSize", "containIntrinsicSize",
      "containIntrinsicWidth", "container", "containerName",
      "counterIncrement", "counterReset", "counterSet",
      "d", "filter",
      "fontSizeAdjust",
      "gridTemplate", "gridTemplateAreas", "gridTemplateColumns",
      "gridTemplateRows",
      "listStyleImage",
      "marker", "markerEnd", "markerMid", "markerStart",
      "mask", "maskImage",
      "maxBlockSize", "maxHeight", "maxInlineSize", "maxWidth",
      "objectViewBox", "offsetPath", "outlineStyle", "overlay",
      "perspective", "positionAnchor",
      "positionArea", "positionTry", "positionTryFallbacks",
      "resize", "rotate",
      "scale",
      "scrollInitialTarget", "scrollMarkerGroup", "scrollSnapAlign",
      "scrollSnapType", "scrollTargetGroup", "scrollTimeline",
      "scrollTimelineName",
      "shapeOutside", "stroke", "strokeDasharray",
      "textBoxTrim", "textCombineUpright",
      "textDecorationLine", "textEmphasisStyle",
      "textShadow", "textTransform",
      "timelineScope", "timelineTrigger", "timelineTriggerName",
      "transform", "translate", "triggerScope",
      "vectorEffect",
      "viewTimeline", "viewTimelineName",
      "viewTransitionClass", "viewTransitionName",
      "webkitAnimation", "webkitAnimationFillMode",
      "webkitAnimationName", "webkitAppRegion",
      "webkitAppearance",
      "webkitBorderAfterStyle", "webkitBorderBeforeStyle",
      "webkitBorderEndStyle", "webkitBorderImage",
      "webkitBorderStartStyle", "webkitBoxReflect",
      "webkitBoxShadow",
      "webkitClipPath", "webkitColumnRuleStyle", "webkitColumnSpan",
      "webkitFilter",
      "webkitLineClamp",
      "webkitMask", "webkitMaskBoxImage", "webkitMaskBoxImageSource",
      "webkitMaskImage",
      "webkitMaxLogicalHeight", "webkitMaxLogicalWidth",
      "webkitPerspective",
      "webkitShapeOutside",
      "webkitTextCombine", "webkitTextDecorationsInEffect",
      "webkitTextEmphasisStyle", "webkitTextSecurity",
      "webkitTransform",
      "cssFloat",
    ])
        if(!s[k]) s[k] = "none";

    for(let k of [
      "backfaceVisibility", "contentVisibility",
      "overflow", "overflowBlock", "overflowInline",
      "overflowX", "overflowY",
      "visibility", "webkitBackfaceVisibility",
    ])
        if(!s[k]) s[k] = "visible";

    for(let k of [
      "display", "scrollTimelineAxis", "viewTimelineAxis",
    ])
        if(!s[k]) s[k] = "block";

    for(let k of [
      "cornerBlockEndShape", "cornerBlockStartShape",
      "cornerBottomLeftShape", "cornerBottomRightShape",
      "cornerBottomShape",
      "cornerEndEndShape", "cornerEndStartShape",
      "cornerInlineEndShape", "cornerInlineStartShape",
      "cornerLeftShape",
      "cornerRightShape",
      "cornerShape",
      "cornerStartEndShape", "cornerStartStartShape",
      "cornerTopLeftShape", "cornerTopRightShape",
      "cornerTopShape",
    ])
        if(!s[k]) s[k] = "round";

    for(let k of [
      "baselineShift",
      "borderBlockEndWidth", "borderBlockStartWidth",
      "borderBottomLeftRadius", "borderBottomRightRadius",
      "borderBottomWidth", "borderEndEndRadius", "borderEndStartRadius",
      "borderInlineEndWidth", "borderInlineStartWidth",
      "borderLeftWidth", "borderRightWidth", "borderSpacing",
      "borderStartEndRadius", "borderStartStartRadius",
      "borderTopLeftRadius", "borderTopRightRadius",
      "borderTopWidth",
      "columnRuleWidth", "cx", "cy",
      "minBlockSize", "minHeight", "minInlineSize", "minWidth",
      "offsetDistance", "outlineOffset", "outlineWidth", "overflowClipMargin",
      "paddingBlockEnd", "paddingBlockStart",
      "paddingBottom", "paddingInlineEnd", "paddingInlineStart",
      "paddingLeft", "paddingRight", "paddingTop",
      "r",
      "scrollMarginBlockEnd", "scrollMarginBlockStart",
      "scrollMarginBottom",
      "scrollMarginInlineEnd", "scrollMarginInlineStart",
      "scrollMarginLeft", "scrollMarginRight", "scrollMarginTop",
      "shapeMargin", "strokeDashoffset",
      "textIndent",
      "webkitBorderAfterWidth", "webkitBorderBeforeWidth",
      "webkitBorderBottomLeftRadius", "webkitBorderBottomRightRadius",
      "webkitBorderEndWidth", "webkitBorderHorizontalSpacing",
      "webkitBorderStartWidth",
      "webkitBorderTopLeftRadius", "webkitBorderTopRightRadius",
      "webkitBorderVerticalSpacing", "webkitColumnRuleWidth",
      "webkitMinLogicalHeight", "webkitMinLogicalWidth",
      "webkitPaddingAfter", "webkitPaddingBefore",
      "webkitPaddingEnd", "webkitPaddingStart",
      "webkitShapeMargin", "webkitTextStrokeWidth",
      "wordSpacing", "x", "y",
    ])
        if(!s[k]) s[k] = "0px";

    for(let k of [
      "marginBlockEnd", "marginBlockStart",
      "marginInlineEnd", "marginInlineStart",
      "marginTop", "marginRight", "marginBottom", "marginLeft",
      "webkitMarginAfter", "webkitMarginBefore",
      "webkitMarginEnd", "webkitMarginStart",
    ])
        if(!s[k]) s[k] = "8px";

    for(let k of [
      "blockSize", "height", "webkitLogicalHeight",
    ])
        if(!s[k]) s[k] = "417px";

    for(let k of [
      "inlineSize", "webkitLogicalWidth", "width",
    ])
        if(!s[k]) s[k] = "764px";

    for(let k of [
      "accentColor", "alignSelf", "alignmentBaseline",
      "animationTimeline", "aspectRatio",
      "backgroundSize", "baselineSource", "bottom",
      "breakAfter", "breakBefore", "breakInside", "bufferedRendering",
      "caretAnimation", "caretShape", "clip", "colorRendering",
      "columnCount", "columnHeight", "columnWidth", "columnWrap", "columns",
      "cursor", "dominantBaseline", "flexBasis",
      "fontKerning", "fontOpticalSizing", "fontSynthesisSmallCaps",
      "fontSynthesisStyle", "fontSynthesisWeight",
      "forcedColorAdjust",
      "gridArea", "gridAutoColumns", "gridAutoRows",
      "gridColumnEnd", "gridColumnStart",
      "gridRowEnd", "gridRowStart",
      "hyphenateCharacter", "hyphenateLimitChars",
      "imageRendering",
      "insetBlockEnd", "insetBlockStart",
      "insetInlineEnd", "insetInlineStart",
      "interactivity", "isolation",
      "justifySelf", "left", "lineBreak",
      "maskSize", "offsetAnchor", "overflowAnchor",
      "overscrollBehavior", "overscrollBehaviorBlock", "overscrollBehaviorInline",
      "overscrollBehaviorX", "overscrollBehaviorY",
      "page", "pageBreakAfter", "pageBreakBefore", "pageBreakInside",
      "placeSelf", "pointerEvents",
      "quotes", "right", "rx", "ry",
      "scrollBehavior",
      "scrollPaddingBlockEnd", "scrollPaddingBlockStart",
      "scrollPaddingBottom",
      "scrollPaddingInlineEnd", "scrollPaddingInlineStart",
      "scrollPaddingLeft", "scrollPaddingRight",
      "scrollPaddingTop",
      "scrollbarColor", "scrollbarGutter", "scrollbarWidth",
      "shapeRendering",
      "tableLayout",
      "textAlignLast",
      "textBoxEdge",
      "textDecorationSkipInk", "textDecorationThickness",
      "textJustify",
      "textRendering", "textSizeAdjust",
      "textUnderlineOffset", "textUnderlinePosition",
      "textWrapStyle",
      "timelineTriggerActiveRange", "timelineTriggerActiveRangeEnd",
      "timelineTriggerActiveRangeStart", "timelineTriggerSource",
      "top", "touchAction",
      "userSelect", "viewTimelineInset",
      "webkitAlignSelf", "webkitBackgroundSize",
      "webkitColumnBreakAfter", "webkitColumnBreakBefore",
      "webkitColumnBreakInside", "webkitColumnCount",
      "webkitColumnWidth", "webkitColumns",
      "webkitFlexBasis", "webkitFontSmoothing",
      "webkitHyphenateCharacter", "webkitLineBreak",
      "webkitLocale", "webkitMaskBoxImageWidth",
      "webkitMaskSize", "webkitTextSizeAdjust",
      "webkitUserDrag", "webkitUserSelect",
      "willChange", "zIndex",
    ])
        if(!s[k]) s[k] = "auto";

    for(let k of [
      "animationDelay", "animationDuration",
      "transitionDelay", "transitionDuration",
      "webkitAnimationDelay", "webkitAnimationDuration",
      "webkitTransitionDelay", "webkitTransitionDuration",
    ])
        if(!s[k]) s[k] = "0s";

    for(let k of [
      "backgroundPositionX", "backgroundPositionY",
      "webkitMaskPositionX", "webkitMaskPositionY",
    ])
        if(!s[k]) s[k] = "0%";

    for(let k of [
      "alignContent", "alignItems",
      "animationDirection", "animationRange",
      "animationRangeEnd", "animationRangeStart",
      "backgroundBlendMode",
      "colorScheme", "columnGap", "containerType",
      "content",
      "fontFeatureSettings",
      "fontLanguageOverride",
      "fontPalette", "fontStyle",
      "fontVariant", "fontVariantAlternates",
      "fontVariantCaps", "fontVariantEastAsian",
      "fontVariantEmoji", "fontVariantLigatures",
      "fontVariantNumeric", "fontVariantPosition",
      "fontVariationSettings",
      "gap",
      "gridColumnGap", "gridGap", "gridRowGap",
      "initialLetter",
      "interestDelayEnd", "interestDelayStart",
      "justifyContent", "justifyItems",
      "letterSpacing", "lineHeight",
      "mathShift", "mathStyle", "mixBlendMode",
      "offsetPosition", "overflowWrap",
      "paintOrder", "placeContent", "placeItems",
      "positionTryOrder",
      "readingFlow", "rowGap",
      "scrollSnapStop", "speak",
      "textBox", "textSpacingTrim",
      "timelineTriggerActivationRange", "timelineTriggerActivationRangeEnd",
      "timelineTriggerActivationRangeStart", "transitionBehavior",
      "unicodeBidi", "viewTransitionGroup",
      "webkitAlignContent", "webkitAlignItems",
      "webkitAnimationDirection", "webkitBoxDirection",
      "webkitColumnGap", "webkitFontFeatureSettings",
      "webkitJustifyContent", "whiteSpace",
      "wordBreak", "wordWrap",
    ])
        if(!s[k]) s[k] = "normal";

// black black black is the color of my true love's hair
    for(let k of [
      "borderBlockEndColor", "borderBlockStartColor",
      "borderBottomColor",
      "borderInlineEndColor", "borderInlineStartColor",
      "borderLeftColor", "borderRightColor", "borderTopColor",
      "caretColor", "color", "columnRuleColor",
      "fill", "floodColor",
      "outlineColor", "stopColor",
      "textDecorationColor", "textEmphasisColor",
      "webkitBorderAfterColor", "webkitBorderBeforeColor",
      "webkitBorderEndColor", "webkitBorderStartColor",
      "webkitColumnRuleColor",
      "webkitTextEmphasisColor", "webkitTextFillColor",
      "webkitTextStrokeColor",
    ]) {
        if(!s[k])  s[k] = s.color;
        if(s[k]) s[k] = color2rgb(s[k]);
        else s[k] = "rgb(0, 0, 0)";
    }

if(s.backgroundColor) s.backgroundColor = color2rgb(s.backgroundColor);
else s.backgroundColor = "rgba(0, 0, 0, 0";

    for(let k of [
      "boxSizing", "webkitBoxSizing",
    ])
        if(!s[k])  s[k] = "content-box";

    for(let k of [
      "backgroundClip", "maskClip", "maskOrigin",
      "webkitBackgroundClip", "webkitMaskClip", "webkitMaskOrigin",
    ])
        if(!s[k])  s[k] = "border-box";

    if(!s.textAlign) s.textAlign = "start";
    if(!s.verticalAlign) s.verticalAlign = "baseline";
// this one is quoted because it has spaces, but rgb(0, 0, 0) has spaces
// and is not quoted, so I don't understand the inconsistency.
    if(!s.fontFamily) s.fontFamily = '"Times New Roman"';

    return s;
}

class CSSRule
{
    constructor() {this.cssText=""; }
    toString() { return this.cssText; }
}
swdc(CSSRule);

// This isn't really right, but it's easy
class CSSRuleList extends Array
{
    constructor() { super(); }
}
swdc(CSSRuleList);

class CSSStyleSheet
{
    constructor() { this.cssRules = new CSSRuleList; }

insertRule(r, idx)
{
    let list = this.cssRules;
    (typeof idx == "number" && idx >= 0 && idx <= list.length || (idx = 0));
    if(typeof r != "string") {
        throw new DOMException("Failed to parse css rule of type '" + typeof r + "'.", "SyntaxError");
    }
// oversimplistic syntax check, not a full parse of the rule.
// Has to start with a reasonable character, have an open brace,
// possibly stuff inside, then an optional close brace.
    if(!/^\s*[a-zA-Z#.:\[][^{}]*{[^{}]*}?\s*$/.test(r)) {
        throw new DOMException("Failed to parse css rule '" + r + "'.", "SyntaxError");
    }
    const z = new CSSRule;
    z.cssText = r;
    if (idx == list.length) list.push(z);
    else list.splice(idx, 0, z);
    mw$.cssGather_r(this);
    return idx;
}

deleteRule(idx)
{
    const list = this.cssRules;
    idx = (idx === undefined ? 0 : idx >>> 0);
    if (idx >= list.length) throw new DOMException("no rule at index " + idx, "IndexSizeError");
    list.splice(idx, 1);
    mw$.cssGather_r(this);
}

removeRule(idx) { this.deleteRule(idx); }

addRule(sel, r, idx)
{
    let list = this.cssRules;
    (typeof idx == "number" && idx >= 0 && idx <= list.length || (idx = list.length));
    r = sel + "{" + r + "}";
    if (idx == list.length) list.push(r);
    else list.splice(idx, 0, r);
}
}
swdc(CSSStyleSheet);

// <time>
class HTMLTimeElement extends HTMLElement
{
    constructor() { super(); }
    get dateTime(){return this.getAttribute("datetime") }
}
swdc(HTMLTimeElement);

// This is for javascript timers. Each timer becomes an instance of this class.
// This has nothing to do with HTMLTimeElement.
class z$Timer extends EventTarget
{
    constructor()
    {
        super();
        this.nodeName = "TIMER"
    }
}
swdc(z$Timer, false);

class HTMLMediaElement extends HTMLElement
{
    constructor() { super(); }
    static {
        const tp = this.prototype;
        tp.autoplay = false;
        tp.muted = false;
        tp.defaultMuted = false;
        tp.paused = false;
        tp.controls = false;
        tp.controller = null;
        tp.volume = 1.0;
        tp.play = eb$playAudio;
        tp.load = eb$voidfunction;
        tp.pause = eb$voidfunction;
    }
    audioTracks = [];
    videoTracks = [];
    textTracks = [];
}
swdc(HTMLMediaElement);

class HTMLAudioElement extends HTMLMediaElement
{
    constructor(t)
    {
        super();
        // arg to constructor is the url of the audio
        if (typeof t == "string") this.src = t;
        if (typeof t == "object") this.src = t.toString();
    }
    static {
        const tp = this.prototype;
        tp.nodeName = "AUDIO";
    }
}
swdc(HTMLAudioElement);
window.Audio = HTMLAudioElement; // alias

class HTMLVideoElement extends HTMLMediaElement
{
    constructor(t)
    {
        super();
        // arg to constructor is the url of the video
        if (typeof t == "string") this.src = t;
        if (typeof t == "object") this.src = t.toString();
    }
    static {
        const tp = this.prototype;
        tp.nodeName = "VIDEO";
    }
}
swdc(HTMLVideoElement);
window.Video = HTMLVideoElement; // alias

/*********************************************************************
AudioContext, for playing music etc.
This one we could implement, but I'm not sure if we should.
If speech comes out of the same speakers as music, as it often does,
you might not want to hear it, you might rather see the url, or have a button
to push, and then you call up the music only if / when you want it.
Not sure what to do, so it's pretty much stubs for now.
*********************************************************************/

class AudioContext
{
    static {
        const tp = this.prototype;
        tp.outputLatency = 1.0;
        tp.createMediaElementSource = eb$voidfunction;
        tp.createMediaStreamSource = eb$voidfunction;
        tp.createMediaStreamDestination = eb$voidfunction;
        tp.createMediaStreamTrackSource = eb$voidfunction;
        tp.suspend = eb$voidfunction;
        tp.close = eb$voidfunction;
    }
}
swdc(AudioContext);

// Canvas method draws a picture. That's meaningless for us,
// but it still has to be there.
class HTMLCanvasElement extends HTMLElement
{
    constructor() { super(); }
    getContext(x)
    {
        return {
            canvas: this,
            addHitRegion: eb$nullfunction,
            arc: eb$nullfunction,
            arcTo: eb$nullfunction,
            beginPath: eb$nullfunction,
            bezierCurveTo: eb$nullfunction,
            clearHitRegions: eb$nullfunction,
            clearRect: eb$nullfunction,
            clip: eb$nullfunction,
            closePath: eb$nullfunction,
            createImageData: eb$nullfunction,
            createLinearGradient: eb$nullfunction,
            createPattern: eb$nullfunction,
            createRadialGradient: eb$nullfunction,
            drawFocusIfNeeded: eb$nullfunction,
            drawImage: eb$nullfunction,
            drawWidgetAsOnScreen: eb$nullfunction,
            drawWindow: eb$nullfunction,
            ellipse: eb$nullfunction,
            fill: eb$nullfunction,
            fillRect: eb$nullfunction,
            fillText: eb$nullfunction,
            getImageData: eb$nullfunction,
            getLineDash: eb$nullfunction,
            isPointInPath: eb$nullfunction,
            isPointInStroke: eb$nullfunction,
            lineTo: eb$nullfunction,
            measureText: function(s) {
                // returns a TextMetrics object, whatever that is.
                // Height and width will depend on the font, but this is just a stub.
                return {height: 12, width: s.length * 7};
            },
            moveTo: eb$nullfunction,
            putImageData: eb$nullfunction,
            quadraticCurveTo: eb$nullfunction,
            rect: eb$nullfunction,
            removeHitRegion: eb$nullfunction,
            resetTransform: eb$nullfunction,
            restore: eb$nullfunction,
            rotate: eb$nullfunction,
            save: eb$nullfunction,
            scale: eb$nullfunction,
            scrollPathIntoView: eb$nullfunction,
            setLineDash: eb$nullfunction,
            setTransform: eb$nullfunction,
            stroke: eb$nullfunction,
            strokeRect: eb$nullfunction,
            strokeText: eb$nullfunction,
            transform: eb$nullfunction,
            translate: eb$nullfunction 
        }
    }

    toDataURL(type)
    {
        // this is just a stub
        return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUAAAAFCAYAAACNbyblAAAADElEQVQImWNgoBMAAABpAAFEI8ARAAAAAElFTkSuQmCC";
    }
}
swdc(HTMLCanvasElement);

// <snork>
class HTMLUnknownElement extends HTMLElement
{
    constructor() { super(); }
}
swdc(HTMLUnknownElement);

// At this point we have defined the descendents of Node.
// Here are classes that don't support innerHTML.
// Overwrite the innerHTML setter so it doesn't do anything.
for(let c of [
DocType, HTMLMetaElement, HTMLLinkElement, HTMLTitleElement,
HTMLBaseElement, Text, Comment,
CharacterData, DocumentFragment,
HTMLHRElement, HTMLImageElement, HTMLScriptElement,
HTMLFrameElement,
HTMLInputElement, HTMLButtonElement, HTMLOptGroupElement, HTMLOptionElement,
HTMLStyleElement, CSSStyleDeclaration,
HTMLMediaElement, HTMLCanvasElement,
HTMLTimeElement,
]) {
    odp(c.prototype, "innerHTML", {
        get: function(){ return this.inner$HTML},
        set: function(h){this.inner$HTML = h}})
    odp(c.prototype, "inner$HTML", {
        value:"", writable:true});
}

class URL
{
    constructor()
    {
        let h = "";
        // chrome blwos up if there is no argument or the argument
        // is not a url.
        if(arguments.length == 1) h= arguments[0];
        if(arguments.length == 2) h= resolveURL(arguments[1], arguments[0]);
        this.href = h;
    }

    rebuild() {
        let h = "";
        if(this.protocol$val) {
            // protocol includes the colon
            h = this.protocol$val;
            let plc = h.toLowerCase();
            if(plc != "mailto:" && plc != "telnet:" && plc != "javascript:")
            h += "//";
        }
        if(this.host$val) {
            h += this.host$val;
        } else if(this.hostname$val) {
            h += this.hostname$val;
            if(this.port$val) h += ":" + this.port$val;
        }
        if(this.pathname$val) {
            // pathname should always begin with /, should we check for that?
            if(!this.pathname$val.match(/^\//))
                h += "/";
            h += this.pathname$val;
        }
        if(this.search$val) {
            // search should always begin with ?, should we check for that?
            h += this.search$val;
        }
        if(this.hash$val) {
            // hash should always begin with #, should we check for that?
            h += this.hash$val;
        }
        this.href$val = h;
        if(this.eb$ctx) {
            // replace the web page
            eb$newLocation('r' + this.eb$ctx + this.href$val + '\n');
        }
    }

    // I've seen websites hijack properties that are getters and setters,
    // so we have to make sure these are writable, for such possibility.
    get protocol() { return this.protocol$val; }
    set protocol(v) { this.protocol$val = v; this.rebuild(); }
    get pathname() { return this.pathname$val; }
    set pathname(v) { this.pathname$val = v; this.rebuild(); }
    get search() { return this.search$val; }
    set search(v) { this.search$val = v; this.rebuild(); }
    get searchParams() { return new URLSearchParams(this.search$val); }
    get hash() { return this.hash$val; }
    set hash(v) {
        if(typeof v != "string") return;
        if(!v.match(/^#/)) v = '#'+v;
        this.hash$val = v;
        this.rebuild();
    }
    get port() { return this.port$val; }
    set port(v) {
        this.port$val = v;
        if(this.hostname$val.length)
            this.host$val = this.hostname$val + ":" + v;
        this.rebuild();
    }
    get hostname() { return this.hostname$val; }
    set hostname(v) {
        this.hostname$val = v;
        if(this.port$val)
            this.host$val = v + ":" +  this.port$val;
        this.rebuild();
    }
    get host() { return this.host$val; }
    // no setter, origin is read only
    get origin() {
        return this.protocol$val ? this.protocol$val + "//" + this.host$val : "null";
    }
    set host(v) {
        this.host$val = v;
        if(v.match(/:/)) {
            this.hostname$val = v.replace(/:.*/, "");
            this.port$val = v.replace(/^.*:/, "");
        } else {
            this.hostname$val = v;
            this.port$val = "";
        }
        this.rebuild();
    }
    get href() { return this.href$val; }

// this setter is complicated so hang on
    set href(v) {
        let inconstruct = true, firstassign = false;
        // if passed a url, turn it back into a string
        if(v === null || v === undefined) v = "";
        if(v.dom$class == "URL" || v instanceof URL) v = v.toString();
        if(typeof v != "string") return;
        if(v.substr(0,7) == "Wp`Set@") v = v.substr(7), firstassign = true;
        // blow up if v is not a url; not yet implemented
        // chrome blows up if not a url
        if(typeof this.href$val == "string") inconstruct = false;
        if(inconstruct) {
            odp(this, "href$val", {enumerable:false, writable:true, value:v});
            odp(this, "protocol$val", {enumerable:false, writable:true, value:""});
            odp(this, "hostname$val", {enumerable:false, writable:true, value:""});
            odp(this, "host$val", {enumerable:false, writable:true, value:""});
            odp(this, "port$val", {enumerable:false, writable:true, value:""});
            odp(this, "pathname$val", {enumerable:false, writable:true, value:""});
            odp(this, "search$val", {enumerable:false, writable:true, value:""});
            odp(this, "hash$val", {enumerable:false, writable:true, value:""});
        } else {
            this.href$val = v;
            this.port$val = this.protocol$val = this.host$val = this.hostname$val = this.pathname$val = this.search$val = this.hash$val = "";
        }
        if(v.match(/^[a-zA-Z]*:/)) {
            this.protocol$val = v.replace(/:.*/, "");
            this.protocol$val += ":";
            v = v.replace(/^[a-zA-z]*:\/*/, "");
        }
        if(v.match(/[/#?]/)) {
            /* contains / ? or # */
            this.host$val = v.replace(/[/#?].*/, "");
            v = v.replace(/^[^/#?]*/, "");
        } else {
            /* no / ? or #, the whole thing is the host, www.foo.bar */
            this.host$val = v;
            v = "";
        }
        // Watch out, ipv6 has : in the middle.
        if(this.host$val.substr(0,1) == '[') { // I'll assume this is ipv6
            if(this.host$val.match(/]:/)) {
                this.hostname$val = this.host$val.replace(/]:.*/, "]");
                this.port$val = this.host$val.replace(/^.*]:/, "");
            } else {
                this.hostname$val = this.host$val;
                //this.port$val = setDefaultPort(this.protocol$val);
            }
        } else {
            if(this.host$val.match(/:/)) {
                this.hostname$val = this.host$val.replace(/:.*/, "");
                this.port$val = this.host$val.replace(/^.*:/, "");
            } else {
                this.hostname$val = this.host$val;
                //this.port$val = setDefaultPort(this.protocol$val);
            }
        }
        // perhaps set protocol to http if it looks like a url?
        // as in edbrowse foo.bar.com
        // Ends in standard tld, or looks like an ip4 address, or starts with www.
        if(this.protocol$val == "" &&
        (this.hostname$val.match(/\.(com|org|net|info|biz|gov|edu|us|uk|ca|au)$/) ||
        this.hostname$val.match(/^\d+\.\d+\.\d+\.\d+$/) ||
        this.hostname$val.match(/^\[[\da-fA-F:]+]$/) ||
        this.hostname$val.match(/^www\..*\.[a-zA-Z]{2,}$/))) {
            this.protocol$val = "http:";
        }
        if(v.match(/[#?]/)) {
            this.pathname$val = v.replace(/[#?].*/, "");
            v = v.replace(/^[^#?]*/, "");
        } else {
            this.pathname$val = v;
            v = "";
        }
        if(this.pathname$val == "")
            this.pathname$val = "/";
        if(v.match(/#/)) {
            this.search$val = v.replace(/#.*/, "");
            this.hash$val = v.replace(/^[^#]*/, "");
        } else {
            this.search$val = v;
        }
        if(!firstassign && this.eb$ctx) {
            // replace the web page
            eb$newLocation('r' + this.eb$ctx + this.href$val + '\n');
        }
    }

    toString() { return this.href$val; }

// use toString in the following - in case they replace toString with their own function.
// Don't just grab href$val, tempting as that may be.

    get length() { return this.toString().length; }
    concat(s) {  return this.toString().concat(s); }
    startsWith(s) {  return this.toString().startsWith(s); }
    endsWith(s) {  return this.toString().endsWith(s); }
    includes(s) {  return this.toString().includes(s); }
    split(s) {  return this.toString().split(s); }
    match(s) {  return this.toString().match(s); }
    replace(s, t) {  return this.toString().replace(s, t); }
    indexOf(s) {  return this.toString().indexOf(s); }
    lastIndexOf(s) {  return this.toString().lastIndexOf(s); }
    charAt(n) {  return this.toString().charAt(n); }
    charCodeAt(n) {  return this.toString().charCodeAt(n); }
    substring(from, to) {  return this.toString().substring(from, to); }
    substr(from, to) {  return this.toString().substr(from, to); }
    slice(from, to) {  return this.toString().slice(from, to); }
    toLowerCase() {  return this.toString().toLowerCase(); }
    toUpperCase() {  return this.toString().toUpperCase(); }
    trim() {  return this.toString().trim(); }
}
swdc(URL);

// z$URL is a synonym, for our own purposes.
swp("z$URL", URL);

/*********************************************************************
If foo is an anchor, then foo.href = "some_url"
builds the url object. Same for frame.src, etc.
I believe that a new URL should be resolved against the base, that is,
/foobar becomes www.xyz.com/foobar, though I'm not sure.
We ought not do this in the generic URL class, but for these assignments, I think yes.
The URL class already resolves when updating a URL,
so this is just for a new url A.href = "/foobar".
There may be shortcuts associated with these url members.
Some websites refer to A.protocol, which has not explicitly been set.
I assume they mean A.href.protocol, the protocol of the url object.
That suggests a loop over classes, then a loop over url components.
*********************************************************************/

(function() {
    const cnlist = ["HTMLAnchorElement.href", "HTMLAreaElement.href",
"HTMLFrameElement.src", "HTMLQuoteElement.cite"];
    for (let k of cnlist) {
        const s = k.split('.');
        const cn = s[0]; // class name
        const u = s[1]; // url name
        odp(window[cn].prototype, u, {
            get: function() { return this.href$2 ? this.href$2.href$val : ""; },
            set: function(h)
            {
                if (h === null || h === undefined) h = "";
                if (h instanceof URL || h.dom$class == "URL") h = h.toString();
                if (typeof h != "string") {
                    alert3(`href set ${typeof h}`);
                    return;
                }
                if (!h) return;
                let last_href = (this.href$2 ? this.href$2.toString() : null);
                this.setAttribute(u, h);
                // special code for setting frame.src, redirect to a new page.
                h = this.href$2.href$val;
                if (this.is$frame && this.eb$expf && last_href != h) {
                    /*
                        There is a nasty corner case here, dont know if it ever
                        happens. What if we are replacing the running frame?
                        window.parent.src = new_url; See if we can get around it
                        this way.
                    */
                    if (window === this.contentWindow) {
                        location = h;
                        return;
                    }
                    delete this.eb$expf;
                    eb$unframe(this); // fix links on the edbrowse side
                    // I can force the opening of this new frame, but should I?
                    this.contentDocument;
                    eb$unframe2(this);
                }
            }
        });
        if(u == "cite") continue;
        const piecelist = ["protocol", "pathname", "host", "search", "hostname", "port", "hash"];
        for (let piece of piecelist)
            odp(window[cn].prototype, piece, {
                get: function() { return this.href$2 ? this.href$2[piece] : null; },
                set: function(x) { if (this.href$2) this.href$2[piece] = x; }
            });
    }
})();

/*********************************************************************
Ok - a.href has all the peices, a.protocol etc.
I don't know if script.src does or not.
I don't think so, so what follows is just like the above but without the pieces.
If one of these classes is suppose to have pieces, then move it to the above,
and also put it in spilldownResolveURL instead of spilldownResolve.
*********************************************************************/

(function() {
    const cnlist = ["HTMLFormElement.action", "HTMLImageElement.src", "HTMLScriptElement.src",
    "HTMLBaseElement.href", "HTMLLinkElement.href", "HTMLMediaElement.src",
    "HTMLObjectElement.data"];
    for(let k of cnlist) {
        const s = k.split('.');
        const cn = s[0]; // class name
        const u = s[1]; // url name
        odp(window[cn].prototype, u, {
            get: function() { return this.href$2 ? this.href$2 : ""},
            set: function(h) {
                if (h instanceof URL || h.dom$class == "URL") h = h.toString();
                if (h === null || h === undefined) h = "";
                if (typeof h != "string") {
                    alert3(`hrefset ${typeof h}`);
                    return;
                }
                if (!h) return;
                this.setAttribute(u, h);
            }
        });
    }
})();

// We can set input.onclick = 'some code to execute";, then invoke
// input.onclick() directly, which means it has to transmute to a function.
// That requires a setter to compile the string, and a getter to return the function.

(function() {
// getter and setter - so that an unassigned handler returns null
function dhp(obj, ev)
{
    const evprop = `${ev}$2`
    odp(window[obj].prototype, ev, {
        get: function() { return this[evprop] ? this[evprop] : null; },
        set: function(f)
        {
            if (db$flags(1))
                alert3(`${(this[evprop] ? "clobber": "create")} ${(this.nodeName ? this.nodeName : this.dom$class)}.${ev}`);
// it should only be a function in the context of a direct assignment
            if(typeof f === "function") {
                odp(this, evprop, {
                    value: f, writable: true, configurable: true});
            }
        }
    });
}

    for(let obj of standard_event_classes) {
        for(let evname of standard_events) dhp(obj, evname);
    }

// window has no attribute system - so include it here
    for(let evname of standard_events) dhp("Window", evname);

// onhashchange from certain places
// Also HTMLFrameSetElement which we have not yet implemented.
    for(let obj of standard_hashchange_classes) dhp(obj, "onhashchange");
   dhp("Window", "onhashchange");
})();

/* A bit hacky but this helper avoids setting something on the prototype of
our event class. Note that it only works where the type of the options are the same as the defaults which seems to be the common case for events.
*/
function setEventOptions(event, options, defaults)
{
    if (!options)
        for (const [k,v] of Object.entries(defaults))
            odp(event, k, {value: v, enumerable: true, writable: true})
    else
        for (const [k,v] of Object.entries(defaults))
            odp(event, k, {
                value: (typeof options[k] === typeof v) ? options[k] : v,
                enumerable: true,
                writable: true
            })
}

class Event
{
    constructor(etype, options)
    {
        odp(this, "timeStamp", {value: new Date().getTime(), enumerable: true});
        if (typeof etype === "string")
            odp(this, "type", {value: etype, enumerable: true});

        setEventOptions(this, options, {bubbles: true, cancelable: true,
            composed: false});
        // Only an event that edbrowse makes, from the user's action, is trusted.
        this.isTrusted = false;
        // in the edbrowse world, we have to say yes to capture,
        // just as we have to say yes to bubble.
        odp(this, "eb$captures", {value: true, writable: true});
        odp(this, "defaultPrevented", {
            value: false, writable: true, enumerable: true
        });
        this.currentTarget = null;
        this.target = null;
        this.eventPhase = 0;
        odp(this, "eb$dispatched", {value: false, writable: true});
        odp(this, "eb$path", {value: null, writable: true});
        odp(this, "stop$propagating", {value: false, writable: true});
        odp(this, "stop$propagating$immediate", {value: false, writable: true});
    }

    get srcElement() { return this.target; }
    preventDefault() { if(this.cancelable) this.defaultPrevented = true; }
    // the nodes this event passes through, target first
    composedPath()
    {
        const p = this.eb$path;
        if (!p) return [];
        // A closed shadow tree is hidden from the listeners outside of it.
        const at = p.indexOf(this.currentTarget);
        let start = 0;
        for (let i = 0; i < at; ++i)
            if (p[i].eb$shadowNode && p[i].mode == "closed") start = i + 1;
        return p.slice(start);
    }
    stopPropagation() { this.stop$propagating = true; }
    stopImmediatePropagation() { this.stop$propagating$immediate = true; }

// deprecated but a lot of people still use it.
    initEvent(t, bubbles, cancel)
    {
// per spec do nothing if we're already dispatched
        if (this.eb$dispatched) return;
        this.type = t;
        this.bubbles = bubbles;
        this.cancelable = cancel;
    }

    initUIEvent(t, bubbles, cancel, unused, detail)
    {
        if (this.eb$dispatched) return;
        this.type = t;
        this.bubbles = bubbles;
        this.cancelable = cancel;
        this.detail = detail;
    }

    initCustomEvent(t, bubbles, cancel, detail)
    {
        if (this.eb$dispatched) return;
        this.type = t, this.bubbles = bubbles;
        this.cancelable = cancel;
        this.detail = detail;
    }
}
swdc(Event);

// various flavors of events; I'm sure there are more than I have here.
class HashChangeEvent extends Event
{
    constructor()
    {
        super("hashchange", {bubbles: false});
        this.eb$captures = false;
    }
}
swdc(HashChangeEvent);

class UIEvent extends Event
{
    constructor(etype, options)
    {
        super(etype, options);
        setEventOptions(this, options, {detail: 0});
        this.view = options && options.view ? options.view : null;
    }
}
swdc(UIEvent);

class MouseEvent extends UIEvent
{
    constructor(etype, options)
    {
        super(etype, options);
        // These are the defaults in the standard. A click that edbrowse
        // makes has no position, like a click from the keyboard.
        setEventOptions(this, options, {
            altKey: false,
            ctrlKey: false,
            shiftKey: false,
            metaKey: false,
            screenX: 0, screenY: 0,
            clientX: 0, clientY: 0,
            movementX: 0, movementY: 0,
            button: 0, buttons: 0,
            relatedTarget: null
        });
    }

    get pageX() { return this.clientX; }
    get pageY() { return this.clientY; }
    get x() { return this.clientX; }
    get y() { return this.clientY; }
    get offsetX() { return 0; }
    get offsetY() { return 0; }
    get layerX() { return 0; }
    get layerY() { return 0; }
    get which() { return this.button + 1; }
    getModifierState(k)
    {
        return !!({Alt: this.altKey, Control: this.ctrlKey,
            Shift: this.shiftKey, Meta: this.metaKey})[k];
    }
    initMouseEvent(...args) { this.initEvent(...args); }
}
swdc(MouseEvent);

class PointerEvent extends MouseEvent
{
    constructor(etype, options)
    {
        super(etype, options);
        setEventOptions(this, options, {
            pointerId: 0,
            width: 1, height: 1,
            pressure: 0, tangentialPressure: 0,
            tiltX: 0, tiltY: 0, twist: 0,
            altitudeAngle: Math.PI / 2, azimuthAngle: 0,
            pointerType: "",
            isPrimary: false
        });
    }

    getCoalescedEvents() { return []; }
    getPredictedEvents() { return []; }
}
swdc(PointerEvent);

class KeyboardEvent extends UIEvent
{
    constructor(etype, options)
    {
        super(etype, options);
        setEventOptions(this, options, {
            key: "", code: "",
            location: 0,
            repeat: false, isComposing: false,
            altKey: false, ctrlKey: false, shiftKey: false, metaKey: false,
            keyCode: 0, charCode: 0, which: 0
        });
    }
    getModifierState(k)
    {
        return !!({Alt: this.altKey, Control: this.ctrlKey,
            Shift: this.shiftKey, Meta: this.metaKey})[k];
    }
}
swdc(KeyboardEvent);

class FocusEvent extends UIEvent
{
    constructor(etype, options)
    {
        super(etype, options);
        this.relatedTarget = options && options.relatedTarget ? options.relatedTarget : null;
    }
}
swdc(FocusEvent);

class InputEvent extends UIEvent
{
    constructor(etype, options)
    {
        super(etype, options);
        setEventOptions(this, options, {inputType: "", isComposing: false});
        this.data = options && typeof options.data == "string" ? options.data : null;
    }
}
swdc(InputEvent);

class WheelEvent extends MouseEvent
{
    constructor(etype, options)
    {
        super(etype, options);
        setEventOptions(this, options, {
            deltaX: 0, deltaY: 0, deltaZ: 0, deltaMode: 0
        });
    }
}
swdc(WheelEvent);

class MessageEvent extends Event
{
    constructor(etype, options)
    {
        super(etype, options);
        const o = options || {};
        this.data = "data" in o ? o.data : null;
        this.origin = "origin" in o ? String(o.origin) : "";
        this.lastEventId = "lastEventId" in o ? String(o.lastEventId) : "";
        this.source = o.source || null;
        this.ports = o.ports || [];
    }
}
swdc(MessageEvent);

class ErrorEvent extends Event
{
    constructor(etype, options)
    {
        super(etype, options);
        setEventOptions(this, options, {
            message: "", filename: "", lineno: 0, colno: 0
        });
        this.error = options ? options.error : undefined;
    }
}
swdc(ErrorEvent);

class ProgressEvent extends Event
{
    constructor(etype, options)
    {
        super(etype, options);
        setEventOptions(this, options, {
            lengthComputable: false, loaded: 0, total: 0
        });
    }
}
swdc(ProgressEvent);

class PromiseRejectionEvent extends Event
{
    constructor(t,o) { super(t,o); }
}
swdc(PromiseRejectionEvent);

class CustomEvent extends Event
{
    constructor(etype, options)
    {
        super(etype, options);
// no idea if the name option is actually valid but based on some js in the wild
        setEventOptions(this, options, {detail: null, name: ""});
        alert3(`customEvent ${etype} opt ${typeof options}`);
    }
}
swdc(CustomEvent);

class XMLHttpRequestEventTarget extends EventTarget
{
    constructor() { super(); }
}
swdc(XMLHttpRequestEventTarget);

class XMLHttpRequestUpload extends XMLHttpRequestEventTarget
{
    constructor() { super(); }
}
swdc(XMLHttpRequestUpload);

class Headers
{
    #map = new Map;

    constructor(headers)
    {
        if (headers instanceof Headers)
            headers.forEach(
                (value, name) => this.append(name, value),this
            );
        else if (Array.isArray(headers))
            headers.forEach((header) => {
                if (header.length != 2)
                    throw new TypeError(
                        `Header pair unexpected length ${header.length}`
                    );
                this.append(header[0], header[1])
            }, this);
        else if (headers)
            Object.getOwnPropertyNames(headers).forEach(
                (name) => this.append(name, headers[name]), this
            );
    }

    #normalizeName(name)
    {
        if (typeof name !== 'string') name = name.toString();
        if (/[^a-z0-9\-#$%&'*+.^_`|~!]/i.test(name) || !name)
            throw new TypeError(`Invalid character in header field: "${name}"`);

        return name.toLowerCase();
    }

    #normalizeValue(value)
    {
        if (typeof value !== "string") value = value.toString();
        return value
    }

    append(name, value)
    {
        name = this.#normalizeName(name);
        value = this.#normalizeValue(value);
        const old_value = this.#map.get(name);
        this.#map.set(name, old_value ? `${old_value} ${value}` : value);
    }

    ["delete"](name)
    {
        this.#map.delete(this.#normalizeName(name));
    }

    get(name)
    {
        return this.#map.get(this.#normalizeName(name));
    }

    has(name)
    {
        return this.#map.has(this.#normalizeName(name));
    }

    set(name, value)
    {
        this.#map.set(
            this.#normalizeName(name), this.#normalizeValue(value)
        );
    }

    /*
        some of these could be provided directly by the map but this makes 
        sure the functions reference this object
    */
    forEach(callback, thisarg)
    {
        for (const [k, v] of this)
            callback.call(thisarg, v, k, this);
    }

    *keys() { for (const [k,_] of this) yield k; }

    *values() { for (const [_,v] of this) yield v; }

    *entries() { yield *this; }

    *[Symbol.iterator]() { for (const [k, v] of this.#map) yield [k, v]; }
}
swc(Headers);

class FetchHelper
{
    #body = null;
    #stream = null;
    #consumed()
    {
        if (!this.#body) return;
        if (this.bodyUsed)
            return Promise.reject(new TypeError('Already read'))
        
        this.bodyUsed = true
    }

    #fileReaderReady(reader)
    {
        return new Promise((resolve, reject) => {
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
        });
    }

    // read the stream that is our body, down to the end
    #drain()
    {
        const reader = this.#body.getReader(), chunks = [];
        let length = 0;
        const step = () => reader.read().then(({value, done}) => {
            if (!done) {
                if (!ArrayBuffer.isView(value))
                    throw new TypeError("body chunk is not a Uint8Array");
                chunks.push(value);
                length += value.byteLength;
                return step();
            }
            const all = new Uint8Array(length);
            let at = 0;
            for (const c of chunks) {
                all.set(new Uint8Array(c.buffer, c.byteOffset, c.byteLength), at);
                at += c.byteLength;
            }
            return all;
        });
        return step();
    }

    // the body as a stream of bytes; nothing is read until the first pull
    get body()
    {
        const b = this.#body, me = this;
        if (b === null || b instanceof ReadableStream) return b;
        return this.#stream ??= new ReadableStream({
            type: "bytes",
            pull(c) {
                me.bodyUsed = true;
                let p;
                if (typeof b == "string")
                    p = Promise.resolve(Uint8Array.from(new TextEncoder().encode(b)));
                else if (b instanceof ArrayBuffer)
                    p = Promise.resolve(new Uint8Array(b));
                else if (b instanceof Blob)
                    p = b.arrayBuffer().then((a) => new Uint8Array(a));
                else
                    throw new TypeError("could not read FormData body as a stream");
                return p.then((u) => {
                    if (u.length) c.enqueue(u);
                    c.close();
                });
            }
        });
    }

    constructor(body=null, options)
    {
        this.bodyUsed = false;
        this.headers = new Headers(options.headers);
        if (
            typeof body === "string" ||
            body instanceof Blob ||
            body instanceof FormData
        ) this.#body = body;
        else if (body instanceof DataView)
            this.#body = body.buffer.slice(0);
        else if (ArrayBuffer.isView(body))
            this.#body = body.buffer.slice(
                body.byteOffset,
                body.byteOffset + body.byteLength
            );
        else if (body instanceof ArrayBuffer)
            this.#body = body.slice(0);
        else if (body instanceof ReadableStream) {
            if (body.locked)
                throw new TypeError("the body stream is locked");
            this.#body = body;
        }
        else if(body)
            this.#body = body.toString();

        if (!this.headers.get('content-type'))
            if (typeof body === "string")
                this.headers.set('content-type', 'text/plain;charset=UTF-8')
            else if (body instanceof Blob && body.type)
                this.headers.set('content-type', body.type);
            else if (body instanceof URLSearchParams)
                this.headers.set(
                    'content-type',
                    'application/x-www-form-urlencoded;charset=UTF-8'
                );
    }

    blob()
    {
        const rejected = this.#consumed();
        if (rejected)
            return rejected;

        if (this.#body instanceof ReadableStream)
            return this.#drain().then((u) => new Blob([u]));

        if (this.#body instanceof Blob)
            return Promise.resolve(this.#body);

        if (this.#body instanceof FormData)
            throw new Error('could not read FormData body as blob')

        return Promise.resolve(new Blob([this.#body]));
    }

    arrayBuffer()
    {
        const rejected = this.#consumed();
        if (rejected)
            return rejected;

        if (this.#body instanceof ReadableStream)
            return this.#drain().then((u) => u.buffer);

        if (this.#body instanceof ArrayBuffer)
            return Promise.resolve(this.#body);

        if (this.#body instanceof FormData)
            throw new Error('could not read FormData body as ArrayBuffer')

        if (this.#body instanceof Blob)
            return this.#body.arrayBuffer();

        // The encoder hands back an array of the master window, perhaps
        // a view of a larger buffer; copy it to an array of this window.
        return Promise.resolve(
            Uint8Array.from(new TextEncoder().encode(this.#body ?? "")).buffer
        );
    }

    bytes() { return this.arrayBuffer().then((a) => new Uint8Array(a)); }

    text()
    {
        const rejected = this.#consumed();
        if (rejected)
            return rejected;

        if (this.#body instanceof FormData)
            throw new Error('could not read FormData body as text')

        if (this.#body instanceof ReadableStream)
            return this.#drain().then((u) => new TextDecoder().decode(u));

        if (this.#body instanceof Blob) {
            const reader = new FileReader();
            const promise = this.#fileReaderReady(reader);
            const match = /charset=([A-Za-z0-9_-]+)/.exec(this.#body.type);
            const encoding = match ? match[1] : 'utf-8';
            reader.readAsText(this.#body, encoding);
            return promise;
        }

        if (this.#body instanceof ArrayBuffer)
            return Promise.resolve(new TextDecoder().decode(this.#body));

        return Promise.resolve(this.#body ?? "");
    }

    formData()
    {
        if (this.#body instanceof FormData)
            return Promise.resolve(this.#body);

        return this.text().then((body) => {
            const form = new FormData();
            body.trim().split('&').forEach((bytes) => {
                if (bytes) {
                    const split = bytes.split('=');
                    const name = split.shift().replace(/\+/g, ' ');
                    const value = split.join('=').replace(/\+/g, ' ');
                    form.append(
                        decodeURIComponent(name), decodeURIComponent(value)
                    );
                }
            });
            return form;
        });
    }

    json()
    {
        return this.text().then(JSON.parse);
    }

    [Symbol.for("FetchHelper.make$options")](props=[])
    {
        const opts = {};
        const prop_set = new Set(props);
        if (prop_set.has("body")) {
            prop_set.delete("body");
            opts.body = this.#body;
            // a stream has but one reader, so split it
            if (opts.body instanceof ReadableStream)
                [this.#body, opts.body] = opts.body.tee();
            this.bodyUsed = true; // we've read the body so should we set this?
        }
        prop_set.add("headers");
        for (const p of prop_set) opts[p] = this[p];
        return opts;
    }

    // the copy has the same body, and the original can still be read
    clone(...args)
    {
        const copy = new this.constructor(...args);
        this.bodyUsed = false;
        return copy;
    }
}
scts(FetchHelper);

class Request extends FetchHelper
{
    constructor(input, options={})
    {
        let url;
        if (input instanceof Request) {
            if (input.bodyUsed)
                throw new TypeError("Already read");

            for (const [k,v] of Object.entries(
                input[Symbol.for("FetchHelper.make$options")]()
            ))
                if(!options[k]) options[k] = v;

            url = input.url;
        }
        else
            url = input.toString();

        super(options.body, options);
        // Not sure if this is right but keeps existing behaviour
        this.url = url || window.location.href;
        this.credentials = options.credentials || 'same-origin';
        this.method = (
            options.method && options.method.toUpperCase()
        ) || 'GET';
        this.mode = options.mode || null;
        this.signal = options.signal || new AbortController().signal;
        this.referrer = options.referrer || null;
        if (this.referrer) this.headers.set("referer", this.referrer);
        if (this.method === 'GET' || this.method === 'HEAD') {
            if (options.body)
                throw new TypeError(
                    'Body not allowed for GET or HEAD requests'
                );
            /*
                technically these should behave slightly differently but,
                unless something actually breaks, I don't see the point in
                rewriting the cache code to support the differences
            */
            const no_cache = new Set(["no-store", "no-cache", "reload"]);
            this.cache = options.cache;
            if (no_cache.has(this.cache))
                this.headers.set("cache-control", "no-cache");
        }
    }

    [Symbol.for("FetchHelper.make$options")]()
    {
        return super[Symbol.for("FetchHelper.make$options")]([
            "credentials",
            "method",
            "mode",
            "signal",
            "referrer",
            "cache",
            "body"
        ]);
    }


    clone() { return super.clone(this); }
}
swc(Request);

class Response extends FetchHelper
{
    constructor(body=null, options={})
    {
        super(body, options);
        this.type = 'default'
        this.status = options.status || 200;
        if (this.status < 200 || this.status > 599)
            throw new RangeError("status out of range");
        this.ok = this.status >= 200 && this.status < 300;
        this.statusText = options.statusText || "";
        this.headers = new Headers(options.headers);
        this.url = options.url || "";
    }

    [Symbol.for("FetchHelper.make$options")](clone=false)
    {
        const props = ["status", "statusText", "url"];
        if (clone) props.push("body");
        return super[Symbol.for("FetchHelper.make$options")](props);
    }

    clone() {
        if (this.bodyUsed) throw new TypeError("Already read");
        const opts = this[Symbol.for("FetchHelper.make$options")](true);
        return super.clone(opts.body, opts);
    }

    static error()
    {
        const response = new Response(null, {status: 200, statusText: ''});
        response.ok = false;
        response.status = 0;
        response.type = "error";
        return response;
    }

    static redirectStatuses = new Set([301, 302, 303, 307, 308]);
    static redirect(url, status)
    {
        if (!Response.redirectStatuses.has(status))
            throw new RangeError("Invalid status code");
        return new Response(null, {status: status, headers: {location: url}});
    }
}
swc(Response);

// Originally implemented by Yehuda Katz
// And since then, from envjs, by Thatcher et al
class XMLHttpRequest extends EventTarget
{
    constructor()
    {
        super();
        this.headers = {};
        this.responseHeaders = {};
        this.upload = new XMLHttpRequestUpload;
    }

    static {
        const tp = this.prototype;
        // defined by the standard: http://www.w3.org/TR/XMLHttpRequest/#xmlhttprequest
        // but not provided by Firefox.  Safari and others do define it.
        tp.UNSENT = 0;
        tp.OPEN = 1;
        tp.HEADERS_RECEIVED = 2;
        tp.LOADING = 3;
        tp.DONE = 4;

        tp.aborted = false;//non-standard
        tp.withCredentials = true;
        tp.readyState$2 = 0;
        tp.async = false;
        tp.responseText = "";
        tp.response = "";
        tp.responseXML = null;
        tp.status = 0;
        tp.statusText = "";
        tp.eb$mt = null;

    }

    // open the request
    open(method, url, async, user, password)
    {
        if (user || password) alert3("xml user and password ignored");
        this.readyState$2 = 1;
        this.aborted = false;
        this.async = (async === false)? false: true;
        this.method = method || "GET";
        alert3("xhr " + (this.async ? "async " : "") + "open " + this.method + " " + url);
        this.url = resolveURL(eb$base, url);
        this.status = 0;
        this.statusText = "";
        // state = 1 and technically that's a change
        // a website might use this to set something up, before send
        // warning: if you don't call open, just set variables, this won't be called;
        // but I think you're suppose to call open
        let e = new Event("readystatechange");
        this.dispatchEvent(e);
    }

    // set request header
    setRequestHeader(header, value)
    {
        if (this.readyState != 1) return; // only in the open state
        const previous = this.headers[header];
        this.headers[header] = previous ? `${previous}, ${value}` : value;
    }

    // get response header
    getResponseHeader(header)
    {
        let rHeader, returnedHeaders;
        if (this.readyState < 3) throw new Error("INVALID_STATE_ERR");

        returnedHeaders = [];
        header = header.toLowerCase();
        for (rHeader in this.responseHeaders)
            if (rHeader.toLowerCase() == header)
                returnedHeaders.push(this.responseHeaders[rHeader]);

        if (returnedHeaders.length) return returnedHeaders.join(", ");
        return null;
    }

    // get all response headers
    getAllResponseHeaders()
    {
        const returnedHeaders = [];
        if (this.readyState < 3) throw new Error("INVALID_STATE_ERR");
        for (const header in this.responseHeaders)
            returnedHeaders.push(`${header}: ${this.responseHeaders[header]}`);
        return returnedHeaders.join("\r\n");
    }

    // Convert FormData to multipart. Surprised there is no open source for this.
    #FormDataMultipart(f)
    {
        let b = null, s = "";
        function sanitizeName(n)
        {
            if (!n) return null;
            if (n.match(/[^ -~]/)) {
                alert3(`name ${n} has invalid characters`)
                n = n.replace(/[^ -~]/g, '?');
            }
            if (n.match(/"/)) {
                alert3(`name ${n} has quotes`)
                n = n.replace(/"/g, '?');
            }
            return n;
        }

        for (const entry of f) {
            if (!b) b = "--" + makeBoundary();
            s += `${b}\r\nContent-Disposition: form-data; name="${sanitizeName(entry[0])}"\r\n`;
            let b64 = false;
            const v = entry[1];
            // nothing seems to cause crome to encode64 the field.
            if (b64) s += "Content-Transfer-Encoding: base64\r\n";
            s += "\r\n";
            if (b64) s += btoa(v).replace(/.{72}/g, (a)=>{return a+"\r\n"});
            else
                /*
                    \n is replaced with \r\n. I don't know about \r on it's own.
                    If we already have \r\n, we don't want to replace \n with \r\n again.
                    This lets us use one of the most fun features of pcre, negative look behind.
                */
                s += v.replace(/(?<!\r)\n/g, "\r\n");
            s += "\r\n";
        }
        // last boundary has extra -- at the end
        if (b) s += `${b}--\r\n`;
        return s;
    }

    // send the request, wait for the data to return, possibly asynchronous
    send(data, parsedoc)
    {
        if (parsedoc) alert3("xml parsedoc ignored");
        let headerstring = "";
        for (const item in this.headers) {
            const v1 = item;
            const v2 = this.headers[item];
            headerstring += v1+': '+v2+'\n';
        }
        if (headerstring) alert3("xhr headers " + headerstring.replace(/\n$/,''));
        let urlcopy = this.url;
        if (urlcopy.match(/[*'";\[\]$\u0000-\u0020\u007f-\uffff]/)) {
            alert3("xhr url does not look encoded");
            // but assume it was anyways, cause it should be
            //urlcopy = encodeURI(urlcopy);
        }
        if (data) {
            // output could be huge if data is huge
            alert3("xhr data " + data);
        }
        // check the sanity of data
        if (data === null || data === undefined) data = "";
        let pd = 0; // how to process the data
        let d8;
        // can't send a request twice.
        if (this.readyState > 1) throw new DOMException("invalid state");
        if (data instanceof Uint16Array) {
            // only Uint8Array has the base64 method
            d8 = new Uint8Array(data.length * 2);
            for (let i = 0; i < data.length; ++i) {
                d8[2*i] = data[i];
                d8[2*i+1] = (data[i]>>8);
            }
            data = d8;
        }
        if (data instanceof Uint32Array) {
            d8 = new Uint8Array(data.length * 4);
            for (let i = 0; i < data.length; ++i) {
                d8[4*i] = data[i];
                d8[4*i+1] = (data[i]>>8);
                d8[4*i+2] = (data[i]>>16);
                d8[4*i+3] = (data[i]>>24);
            }
            data = d8;
        }
        if (data instanceof Uint8Array) {
            pd = 1;
            data = data.toBase64();
        }
        if (data instanceof FormData) {
            data = this.#FormDataMultipart(data);
        }
        // what do we do about Uint16Array and Uint32Array?
        // some things we can just stringify
        if (data instanceof URLSearchParams) {
            data = data.toString();
        }
        if (typeof data != "string")
            alert3(`payload data has improper type ${typeof data}`);

        // A data: url holds its own response; nothing goes to the network.
        // URL.createObjectURL() makes such a url, so this covers blobs too.
        const dm = urlcopy.match(/^data:([^,]*),(.*)$/is);
        if (dm) {
            let entire = "0\r\n\r\n0\r\n\r\n\r\n\r\n";
            try {
                let type = dm[1], body = decodeURIComponent(dm[2].replace(/#.*/s, ""));
                if (type.match(/;\s*base64$/i)) {
                    type = type.replace(/;\s*base64$/i, "");
                    body = new TextDecoder().decode(
                        Uint8Array.fromBase64(body.replace(/\s/g, "")));
                }
                type ||= "text/plain;charset=US-ASCII";
                entire = `1\r\n\r\n200\r\n\r\n${urlcopy}\r\n\r\nContent-Type: ${type}\r\n\r\n${body}`;
            } catch(e) {
                alert3("bad data url " + e);
            }
            if (!this.async) {
                this.$entire = entire;
                this.parseResponse();
                return;
            }
            this.$entire = "async";
            setTimeout(() => {
                if (this.aborted) return;
                this.$entire = entire;
                this.parseResponse();
            }, 0);
            return;
        }

        this.$entire = eb$fetchHTTP.call(
            this, urlcopy, this.method, headerstring, data, pd);
        if (this.$entire != "async") this.parseResponse();
    }

    // The fetch in the background cannot be stopped, so it runs on,
    // and what it brings back is ignored.
    abort()
    {
        const inflight = this.$entire === "async" && !this.aborted;
        this.aborted = true;
        this.status = 0;
        this.statusText = "";
        if (inflight) {
            this.readyState$2 = 4;
            for (const t of ["readystatechange", "abort", "loadend"]) {
                const e = new Event;
                e.initEvent(t, true, true);
                this.dispatchEvent(e);
            }
        }
        // opened and not yet sent stays opened
        if (this.readyState$2 == 4) this.readyState$2 = 0;
    }

    // parse the returned data
    parseResponse()
    {
        if (this.aborted) return;
        // $entire holds success, http code, url, headers and body,
        // separated by blank lines; see nat_fetchHTTP and httpConnectBack3.
        // Cut off the four leading fields one by one, and keep the rest as
        // the body. Do not split the whole string: the body is arbitrary data
        // and may contain a blank line itself, which would truncate it.
        // A missing separator leaves the remaining fields empty.
        const fields = [];
        let rest = this.$entire;
        for (let i = 0; i < 4; ++i) {
            const j = rest.indexOf("\r\n\r\n");
            if (j < 0) {
                fields.push(rest);
                rest = "";
                continue;
            }
            fields.push(rest.slice(0, j));
            rest = rest.slice(j + 4);
        }
        let success = parseInt(fields[0]);
        let code = parseInt(fields[1]);
        let url2 = fields[2];
        let http_headers = fields[3];
        this.responseText = rest;
        // some want responseText, some just want response
        this.response = this.responseText;
        let hhc = http_headers.split(/\r?\n/);
        for (let i=0; i<hhc.length; ++i) {
            let value1 = hhc[i];
            if (!value1.match(/:/)) continue;
            let value2 = value1.replace(/:.*/, "");
            let value3 = value1.replace(/^.*?:/, "");
            this.responseHeaders[value2] = value3.trim();
        }

        this.readyState$2 = 4;
        this.responseURL = url2.replace(/#.*/,"");
        if (success) {
            this.status = code;
            // need a real statusText for the codes
            this.statusText = (code == 200 ? "OK" : "http error " + code);
            // Should we run the xml parser if the status was not 200?
            // And should we run it before the onreadystatechange function?
            let ct = this.getResponseHeader("content-type");
            if (!ct) ct = "text/xml"; // default
            // if overrideMimeType called, should we replace it in headers, or just here?
            if (this.eb$mt) ct = this.eb$mt;
            if (ct) ct = ct.toLowerCase().replace(/;.*/,'');
            if (code >= 200 && code < 300 && ct && (ct == "text/xml" || ct == "application/xml")) {
                alert3("parsing the response as xml");
                this.responseXML = (new (DOMParser)()).parseFromString(this.responseText, "text/xml");
            }

            // I'll do the load events, not loadstart or progress or loadend etc.
            // readyState comes first though
            let e = new Event;
            e.initEvent("readystatechange", true, true);
            this.dispatchEvent(e);
            // now for onload
            e = new Event;
            e.initEvent("load", true, true);
            e.loaded = this.response.length;
            this.dispatchEvent(e);
            // I don't understand the upload object at all
            e = new Event;
            e.initEvent("load", true, true);
            e.loaded = this.response.length;
            this.upload.dispatchEvent(e);
        }
        else {
            this.status = 0;
            this.statusText = "network error";
            // tell the script that the request failed
            let e = new Event;
            e.initEvent("readystatechange", true, true);
            this.dispatchEvent(e);
            e = new Event;
            e.initEvent("error", true, true);
            this.dispatchEvent(e);
        }
    }

    toString (){ return "[object XMLHttpRequest]"; }
    // make sure readyState is readonly
    get readyState() {     return this.readyState$2; }
    overrideMimeType(t) { if(typeof t == "string") this.eb$mt = t; }
}
swdc(XMLHttpRequest);

class Validity
{
/*********************************************************************
All these should be getters, or should they?
Consider the tooLong attribute.
tooLong could compare the length of the input with the maxLength attribute,
that's what the gettter would do, but edbrowse already does that at entry time.
In general, shouldn't edbrowse check for most r all of these on entry,
so that most of these wouldn't have to do anything?
patternMismatch on email and url, etc.
One thing that always has to be a getter is valueMissing,
cause <input> starts out empty.
*********************************************************************/
    static {
        const tp = this.prototype;
        tp.badInput = tp.customError = tp.patternMismatch =
        tp.rangeOverflow = tp.rangeUnderflow = tp.stepMismatch =
        tp.tooLong = tp.tooShort =
        tp.typeMismatch = false;
    }
    get valueMissing()
    {
        let o = this.owner;
        return o.required && o.value == "";
    }
    get valid()
    {
        // we would only need to check items with getters
        return !(this.valueMissing);
    }
}
swdc(Validity);

class CustomElementRegistry
{
    constructor()
    {
        Object.defineProperty(this, "map", {value: new Map});
        // promises from whenDefined(), for names not yet defined
        Object.defineProperty(this, "waiting", {value: new Map});
    }

    // A promise for the class of this name, once it is defined.
    whenDefined(name)
    {
        if (typeof name != "string" || !name.match(/.-./))
            return Promise.reject(new DOMException(`name ${name} is invalid`, "SyntaxError"));
        const o = this.map.get(name);
        if (o) return Promise.resolve(o.construct);
        let w = this.waiting.get(name);
        if (!w) {
            w = {};
            w.promise = new Promise((resolve) => { w.resolve = resolve; });
            this.waiting.set(name, w);
        }
        return w.promise;
    }

    // We customize tags when they are created, and define() goes back
    // for those already in the document, so there is nothing left to do here.
    upgrade(root) { }

    define(name, ctor, options)
    {
        let ext = "";
        if(typeof options == "object" && options.extends) ext = options.extends;
        if(ext) alert3("define custom element " + name + " extends " + ext);
        else alert3("define custom element " + name);
        if (typeof name != "string") throw new DOMException("name is not a string");
        if (!name.match(/.-./)) throw new DOMException(`name ${name} is invalid`);
        if (this.map.has(name)) throw new UnsupportedError(`name ${name} already defined`);
        if (typeof ctor != "function") throw new DOMException("not a function");
        const o = {construct: ctor};
        // what other stuff should we remember in o?
        this.map.set(name, o);
        // check to see if we already have tags of this nature.
        // If so replace them
        let cnt = 0;
        const name2 = name.toUpperCase();
        for (const t of gebtn(document, "*", true, false)) {
            if(t.tagName != name2) continue;
            // be sure to use createElement, so we get a tag in the C world
            const replacement = document.createElement(name);
            let child;
            while (child = t.firstChild)
                replacement.appendChild(child);
            if (t.attributes$2)
                for (const attr of t.attributes)
                    replacement.setAttribute(attr.name, attr.value);
// this line links replacement into the tree and triggers connectedCallback()
            t.replaceWith(replacement);
            ++cnt;
        }
        if (cnt) alert3(`${cnt} ${name} tags already exist; these have been customized retroactively`);
        const w = this.waiting.get(name);
        if (w) {
            this.waiting.delete(name);
            w.resolve(ctor);
        }
    }

    get(name)
    {
        if(typeof name != "string") throw new DOMException("name is not a string");
        /* It looks like we need to allow people to get whatever an return
        undefined if it's not there which'll be the case if the name is invalid.
        Since we're using a map to hold everything there's no risk of using this
        to grab bits of the object hierarchy. */
        const o = this.map.get(name);
        return o ? o.construct : undefined;
    }

    getName(c)
    {
        // Just look through all the elements. This is not called often,
        // and there are rarely more than a few custom elements.
        for(let e of this.map)
            if(e[1].construct == c) return e[0];
        return null;
    }
}
// create the global custom element registry for the page.
// We don't have scoped custom element registries yet which is fine as it
// isn't fully supported elsewhere
swpv("customElements", new CustomElementRegistry);

// find the constructor for a custom element. This is part of html parsing.
// It is either the original browse, innerHTML, or document.write.
swp("findClass4Tag", function(tagname, above) {
    if(!above) alert4(`searching for custom ${tagname}`);
    else alert4(`searching for custom ${tagname} under ${above.nodeName} ${above.eb$seqno}`);
    let ce = customElements, f, f2;
// see if there is another registry in our scope
    while(above) {
        if(above.custom$Elements) {
            ce = above.custom$elements;
            break;
        }
// don't go up past document
        if(above.nodeType == 9) break;
        above = above.parentNode;
    }
    f = ce.get(tagname);
    if(!f) return new HTMLElement; // revert back to the default constructor
    try {
        f2 = new f;
    } catch(e) {
        alert3(`${tagname} constructor: ${e}`);
        return new HTMLElement;
    }
    Object.defineProperty(f2, "connectedCallback$pending", {value:!!f2.connectedCallback, writable:true})
    Object.defineProperty(f2, "disconnectedCallback$pending", {value:false, writable:true})
    return f2;
});

// make sure to wrap global dispatchEvent, so this becomes this window,
// and not the shared window.
swp("dispatchEvent", mw$.dispatchEvent.bind(window))
swp("addEventListener", mw$.addEventListener.bind(window))
swp("removeEventListener", mw$.removeEventListener.bind(window))
// importNode is the same as cloneNode, except it is copying a tree
// of objects from another context into the current context.
// Set the second parameter to true to indicate this.
sdpc("importNode", function(start,deep) {
    return mw$.cloneNodeHelper(start,deep, 1);
})

// link functions from the shared window into document
sdp("nodeContains", mw$.nodeContains)
sdpc("createNodeIterator", mw$.createNodeIterator)
sdpc("createTreeWalker", mw$.createTreeWalker)
// a loose attribute, to be given a value and handed to setAttributeNode
sdpc("createAttribute", function(name) {
    name = "" + name;
    if(!name || name.match(/[\s\/>=]/))
        throw new DOMException(`'${name}' is not a valid attribute name.`, "InvalidCharacterError");
    const a = new Attr;
    a.name = this.eb$xml ? name : name.toLowerCase();
    a.value = "";
    a.specified = true;
    return a;
})
sdpc("eb$xml", false)
sdpc("close", eb$voidfunction)
sdpc("write", eb$write)
sdpc("writeln", eb$writeln)
sdpc("hasFocus", eb$hasFocus)
sdp("eb$ctx", eb$ctx)
sdp("eb$seqno", 0)

/* An ok (object keys) function for javascript/dom debugging.
 * This is in concert with the jdb command in edbrowse.
 * I know, it doesn't start with eb$ but I wanted an easy,
 * mnemonic command that I could type in quickly.
 * If a web page creates an ok function it will override this one.
And that does happen, e.g. the react system, so $ok is an alias for this. */
swpc("ok", Object.keys)
swpc("$ok", ok)

swp("nodeName", "WINDOW") // in case you want to start at the top.
sdpc("ownerDocument", null)

// produce a stack for debugging purposes
swp("step$stack", function(){
var s = "you shouldn't see this";
try { 'use strict'; eval("yyz$"); } catch(e) { s = e.stack; }
// Lop off some leading lines that don't mean anything.
for(var i = 0; i<5; ++i)
s = s.replace(/^.*\n/, "");
return s;
})

if(top == window) {
swpc("step$l", 0)
swpc("step$val", "")
swpc("step$go", "")
// First line of js in the base file of your snapshot might be
// step$l = 0, step$go = "c275";
// to start tracing at c275
} else {
// step$l should control the entire session, all frames.
// This is a trick to have a global variable across all frames.
odp(window, "step$l", {get:function(){return top.step$l}, set:function(x){top.step$l=x}});
odp(window, "step$go", {get:function(){return top.step$go}, set:function(x){top.step$go=x}});
// I don't use this trick on step$exp, because an expression should really live within its frame
}

swp("$zct", {}) // counters for trace points
function trace$ch(k) {
var c=($zct[k]>=0?++$zct[k]:($zct[k]=1));
step$val = k+":"+c;
var trip=false;
if(k === step$go||typeof step$exp==='string'&&eval(step$exp)) trip = true;
return trip ? 2 : step$l;
}

sdpc("open", function() { return this })

/* Some visual attributes of the window.
 * These are simulations as edbrowse has no screen.
 * Better to have something than nothing at all. */
swp("height", 768)
swp("width", 1024)
swpv("innerHeight", 768)
swpv("innerWidth", 1024)
swpv("outerHeight", 768)
swpv("outerWidth", 1024)
swpv("pageXOffset", 0)
swpv("scrollX", 0)
swpv("pageYOffset", 0)
swpv("scrollY", 0)
swpv("devicePixelRatio", 1.0)
// document.status is removed because it creates a conflict with
// the status property of the XMLHttpRequest implementation
swp("defaultStatus", 0)
swp("returnValue", true)
swpv("menubar", mw$.generalbar)
swpv("statusbar", mw$.generalbar)
swpv("scrollbars", mw$.generalbar)
swpv("toolbar", mw$.generalbar)
swpv("personalbar", mw$.generalbar)
swp("resizable", true)
swp("directories", false)
if(window == top) {
swpvc("name", "unspecifiedFrame")
} else {
odp(window, "name", {get:function(){return frameElement.name}});
// there is no setter here, should there be? Can we set name to something?
// Should it propagate back up to the frame element name?
}

sdp("bgcolor", "white")
sdp("contentType", "text/html")
function readyStateComplete() {
    document.readyState$2 = "complete"; document.activeElement = document.body;
    let e = new Event;
    e.initEvent("readystatechange", true, true);
    document.dispatchEvent(e);
}

swpv("screen", {
height: 768, width: 1024,
availHeight: 768, availWidth: 1024, availTop: 0, availLeft: 0,
colorDepth: 24})

// DOMPoint and DOMMatrix, the 4x4 matrix of a css transform.
// We draw nothing, but scripts do this arithmetic and expect right answers.
;(function() {
const K = ["m11", "m12", "m13", "m14", "m21", "m22", "m23", "m24",
"m31", "m32", "m33", "m34", "m41", "m42", "m43", "m44"];
const ID = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const num = (x, d) => x === undefined ? d : +x;

class DOMPointReadOnly {
    constructor(x, y, z, w) { this.x = num(x, 0); this.y = num(y, 0); this.z = num(z, 0); this.w = num(w, 1); }
    static fromPoint(p) { p = p || {}; return new this(p.x, p.y, p.z, p.w); }
    matrixTransform(m) { return DOMMatrixReadOnly.fromMatrix(m).transformPoint(this); }
    toJSON() { return {x: this.x, y: this.y, z: this.z, w: this.w}; }
}
class DOMPoint extends DOMPointReadOnly { }

// a transform list such as translate(10px, 20px) rotate(30deg)
function parse(text) {
    let m = new DOMMatrix;
    text = text.trim();
    if (text == "" || text == "none") return m;
    const re = /\s*([a-zA-Z0-9]+)\s*\(([^)]*)\)\s*/y;
    let t, found = false;
    while ((t = re.exec(text))) {
        found = true;
        const raw = t[2].split(",").map((x) => x.trim());
        const v = raw.map((x) => parseFloat(x));
        if (v.some(isNaN)) throw new DOMException("Failed to parse '" + text + "'.", "SyntaxError");
        const deg = (i) => {
            const x = raw[i];
            if (/grad$/.test(x)) return v[i] * 0.9;
            if (/rad$/.test(x)) return v[i] * 180 / Math.PI;
            if (/turn$/.test(x)) return v[i] * 360;
            return v[i];
        };
        switch (t[1]) {
        case "matrix":
            if (v.length != 6) throw new DOMException("Failed to parse '" + text + "'.", "SyntaxError");
            m.multiplySelf(new DOMMatrix(v)); break;
        case "matrix3d":
            if (v.length != 16) throw new DOMException("Failed to parse '" + text + "'.", "SyntaxError");
            m.multiplySelf(new DOMMatrix(v)); break;
        case "translate": m.translateSelf(v[0], num(v[1], 0)); break;
        case "translateX": m.translateSelf(v[0], 0); break;
        case "translateY": m.translateSelf(0, v[0]); break;
        case "translateZ": m.translateSelf(0, 0, v[0]); break;
        case "translate3d": m.translateSelf(v[0], v[1], v[2]); break;
        case "scale": m.scaleSelf(v[0], num(v[1], v[0])); break;
        case "scaleX": m.scaleSelf(v[0], 1); break;
        case "scaleY": m.scaleSelf(1, v[0]); break;
        case "scaleZ": m.scaleSelf(1, 1, v[0]); break;
        case "scale3d": m.scaleSelf(v[0], v[1], v[2]); break;
        case "rotate": case "rotateZ": m.rotateSelf(0, 0, deg(0)); break;
        case "rotateX": m.rotateSelf(deg(0), 0, 0); break;
        case "rotateY": m.rotateSelf(0, deg(0), 0); break;
        case "skewX": m.skewXSelf(deg(0)); break;
        case "skewY": m.skewYSelf(deg(0)); break;
        default: throw new DOMException("Failed to parse '" + text + "'.", "SyntaxError");
        }
        if (re.lastIndex == text.length) return m;
    }
    throw new DOMException("Failed to parse '" + text + "'.", "SyntaxError");
}

class DOMMatrixReadOnly {
    #two = true;
    constructor(init) {
        let v = ID;
        if (typeof init == "string") {
            const m = parse(init);
            v = K.map((k) => m[k]);
            this.#two = m.is2D;
        } else if (init !== undefined) {
            v = Array.from(init, Number);
            if (v.length == 6) v = [v[0],v[1],0,0, v[2],v[3],0,0, 0,0,1,0, v[4],v[5],0,1];
            else if (v.length == 16) this.#two = false;
            else throw new TypeError("The sequence must contain 6 elements for a 2D matrix or 16 elements for a 3D matrix.");
        }
        for (let i = 0; i < 16; ++i) this[K[i]] = v[i];
    }
    static fromMatrix(o) {
        o = o || {};
        if (o instanceof DOMMatrixReadOnly) {
            const m = new this(K.map((k) => o[k]));
            m.#two = o.#two;
            return m;
        }
        const g = (k, alt, d) => o[k] !== undefined ? +o[k] : o[alt] !== undefined ? +o[alt] : d;
        const v = [g("m11","a",1), g("m12","b",0), num(o.m13,0), num(o.m14,0),
        g("m21","c",0), g("m22","d",1), num(o.m23,0), num(o.m24,0),
        num(o.m31,0), num(o.m32,0), num(o.m33,1), num(o.m34,0),
        g("m41","e",0), g("m42","f",0), num(o.m43,0), num(o.m44,1)];
        const m = new this(v);
        m.#two = o.is2D !== undefined ? !!o.is2D : m.#flat();
        return m;
    }
    static fromFloat32Array(a) { return new this(a); }
    static fromFloat64Array(a) { return new this(a); }
    #flat() {
        return !this.m13 && !this.m14 && !this.m23 && !this.m24 && !this.m31 &&
        !this.m32 && !this.m34 && !this.m43 && this.m33 == 1 && this.m44 == 1;
    }
    get is2D() { return this.#two && this.#flat(); }
    get isIdentity() { return K.every((k, i) => this[k] == ID[i]); }
    get a() { return this.m11; } set a(x) { this.m11 = x; }
    get b() { return this.m12; } set b(x) { this.m12 = x; }
    get c() { return this.m21; } set c(x) { this.m21 = x; }
    get d() { return this.m22; } set d(x) { this.m22 = x; }
    get e() { return this.m41; } set e(x) { this.m41 = x; }
    get f() { return this.m42; } set f(x) { this.m42 = x; }

    // this = left x right, both given as the 16 values; two says if the result can be 2D
    static #set(m, l, r, two) {
        for (let c = 0; c < 4; ++c) for (let row = 0; row < 4; ++row) {
            let x = 0;
            for (let k = 0; k < 4; ++k) x += l[k * 4 + row] * r[c * 4 + k];
            m[K[c * 4 + row]] = x;
        }
        m.#two = two;
        return m;
    }
    #v() { return K.map((k) => this[k]); }
    // post multiply by the 16 values r
    #post(r, flat) { return DOMMatrixReadOnly.#set(this, this.#v(), r, this.#two && flat); }

    multiplySelf(o) {
        o = o instanceof DOMMatrixReadOnly ? o : DOMMatrix.fromMatrix(o);
        return DOMMatrixReadOnly.#set(this, this.#v(), o.#v(), this.#two && o.#two);
    }
    preMultiplySelf(o) {
        o = o instanceof DOMMatrixReadOnly ? o : DOMMatrix.fromMatrix(o);
        return DOMMatrixReadOnly.#set(this, o.#v(), this.#v(), this.#two && o.#two);
    }
    translateSelf(x, y, z) {
        x = num(x, 0), y = num(y, 0), z = num(z, 0);
        return this.#post([1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1], !z);
    }
    scaleSelf(sx, sy, sz, ox, oy, oz) {
        sx = num(sx, 1), sy = num(sy, sx), sz = num(sz, 1);
        ox = num(ox, 0), oy = num(oy, 0), oz = num(oz, 0);
        this.translateSelf(ox, oy, oz);
        this.#post([sx,0,0,0, 0,sy,0,0, 0,0,sz,0, 0,0,0,1], sz == 1);
        return this.translateSelf(-ox, -oy, -oz);
    }
    scale3dSelf(s, ox, oy, oz) { s = num(s, 1); return this.scaleSelf(s, s, s, ox, oy, oz); }
    rotateSelf(rx, ry, rz) {
        rx = num(rx, 0);
        if (ry === undefined && rz === undefined) rz = rx, rx = 0, ry = 0;
        ry = num(ry, 0), rz = num(rz, 0);
        const t = (d) => { const a = d * Math.PI / 180; return [Math.cos(a), Math.sin(a)]; };
        let [c, s] = t(rz);
        if (rz) this.#post([c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1], true);
        [c, s] = t(ry);
        if (ry) this.#post([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1], false);
        [c, s] = t(rx);
        if (rx) this.#post([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1], false);
        return this;
    }
    rotateFromVectorSelf(x, y) {
        x = num(x, 0), y = num(y, 0);
        return x || y ? this.rotateSelf(Math.atan2(y, x) * 180 / Math.PI) : this;
    }
    skewXSelf(d) { return this.#post([1,0,0,0, Math.tan(num(d, 0) * Math.PI / 180),1,0,0, 0,0,1,0, 0,0,0,1], true); }
    skewYSelf(d) { return this.#post([1,Math.tan(num(d, 0) * Math.PI / 180),0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], true); }
    invertSelf() {
        const m = this.#v(), inv = new Array(16);
        // cofactors of a 4x4, the long way
        inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
        inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
        inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
        inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
        inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
        inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
        inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
        inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
        inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
        inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
        inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
        inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];
        inv[3] = -m[1]*m[6]*m[11] + m[1]*m[7]*m[10] + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7] + m[9]*m[3]*m[6];
        inv[7] = m[0]*m[6]*m[11] - m[0]*m[7]*m[10] - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7] - m[8]*m[3]*m[6];
        inv[11] = -m[0]*m[5]*m[11] + m[0]*m[7]*m[9] + m[4]*m[1]*m[11] - m[4]*m[3]*m[9] - m[8]*m[1]*m[7] + m[8]*m[3]*m[5];
        inv[15] = m[0]*m[5]*m[10] - m[0]*m[6]*m[9] - m[4]*m[1]*m[10] + m[4]*m[2]*m[9] + m[8]*m[1]*m[6] - m[8]*m[2]*m[5];
        const det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
        if (!det) {
            // no inverse: everything is NaN, and it is not 2D any more
            for (const k of K) this[k] = NaN;
            this.#two = false;
            return this;
        }
        for (let i = 0; i < 16; ++i) this[K[i]] = inv[i] / det;
        return this;
    }
    setMatrixValue(text) {
        const m = parse("" + text);
        for (const k of K) this[k] = m[k];
        this.#two = m.is2D;
        return this;
    }

    #copy() { return DOMMatrix.fromMatrix(this); }
    multiply(o) { return this.#copy().multiplySelf(o); }
    translate(x, y, z) { return this.#copy().translateSelf(x, y, z); }
    scale(sx, sy, sz, ox, oy, oz) { return this.#copy().scaleSelf(sx, sy, sz, ox, oy, oz); }
    scale3d(s, ox, oy, oz) { return this.#copy().scale3dSelf(s, ox, oy, oz); }
    scaleNonUniform(sx, sy) { return this.#copy().scaleSelf(sx, num(sy, 1)); }
    rotate(rx, ry, rz) { return this.#copy().rotateSelf(rx, ry, rz); }
    rotateFromVector(x, y) { return this.#copy().rotateFromVectorSelf(x, y); }
    skewX(d) { return this.#copy().skewXSelf(d); }
    skewY(d) { return this.#copy().skewYSelf(d); }
    inverse() { return this.#copy().invertSelf(); }
    flipX() { return this.#copy().#post([-1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], true); }
    flipY() { return this.#copy().#post([1,0,0,0, 0,-1,0,0, 0,0,1,0, 0,0,0,1], true); }
    transformPoint(p) {
        p = DOMPoint.fromPoint(p);
        const {x, y, z, w} = p;
        return new DOMPoint(
        this.m11 * x + this.m21 * y + this.m31 * z + this.m41 * w,
        this.m12 * x + this.m22 * y + this.m32 * z + this.m42 * w,
        this.m13 * x + this.m23 * y + this.m33 * z + this.m43 * w,
        this.m14 * x + this.m24 * y + this.m34 * z + this.m44 * w);
    }
    toFloat32Array() { return new Float32Array(this.#v()); }
    toFloat64Array() { return new Float64Array(this.#v()); }
    toJSON() {
        const o = {a: this.a, b: this.b, c: this.c, d: this.d, e: this.e, f: this.f};
        for (const k of K) o[k] = this[k];
        o.is2D = this.is2D; o.isIdentity = this.isIdentity;
        return o;
    }
    toString() {
        const v = this.#v();
        if (v.some((x) => !isFinite(x))) throw new DOMException("DOMMatrix cannot be serialized with NaN or Infinity values.", "InvalidStateError");
        if (this.is2D) return "matrix(" + [this.a, this.b, this.c, this.d, this.e, this.f].join(", ") + ")";
        return "matrix3d(" + v.join(", ") + ")";
    }
}
class DOMMatrix extends DOMMatrixReadOnly { }
// the read-only class keeps the methods that return a new matrix
for (const k of ["multiplySelf", "preMultiplySelf", "translateSelf", "scaleSelf",
"scale3dSelf", "rotateSelf", "rotateFromVectorSelf", "skewXSelf", "skewYSelf",
"invertSelf", "setMatrixValue"]) {
    odp(DOMMatrix.prototype, k, {value: DOMMatrixReadOnly.prototype[k], writable: true, configurable: true});
    delete DOMMatrixReadOnly.prototype[k];
}
for (const c of [DOMPointReadOnly, DOMPoint, DOMMatrixReadOnly, DOMMatrix]) {
    odp(c.prototype, Symbol.toStringTag, {value: c.name, configurable: true});
    sfts(c);
    swpc(c.name, c);
}
swpc("WebKitCSSMatrix", DOMMatrix);
})();

// The console. Everything goes to the debug log at level 3.
// Pages replace console, or wrap its methods, so it is changeable.
;(function() {
// all the arguments, not just the first, and an error brings its stack
const text = (args) => args.map((a) => {
    try {
        if(a instanceof Error) return a.stack ? a + "\n" + a.stack : "" + a;
        return typeof a == "symbol" ? a.toString() : "" + a;
    } catch(e) { return "[object]"; }
}).join(" ");
const put = (level) => function(...args) { mw$.logtime(3, level, text(args)); };
const label = (l) => l === undefined ? "default" : "" + l;
const counts = new Map, timers = new Map;
const c = {
debug: put("debug"), log: put("log"), info: put("info"),
warn: put("warn"), error: put("error"),
dir: put("dir"), dirxml: put("dirxml"), table: put("table"),
group: put("group"), groupCollapsed: put("group"), groupEnd() { },
trace(...args) { mw$.logtime(3, "trace", text(args) + "\n" + new Error().stack); },
assert(ok, ...args) { if(!ok) mw$.logtime(3, "error", "Assertion failed" + (args.length ? ": " + text(args) : "")); },
count(l) { l = label(l); const n = (counts.get(l) || 0) + 1; counts.set(l, n); mw$.logtime(3, "count", l + ": " + n); },
countReset(l) { counts.delete(label(l)); },
time(l) { timers.set(label(l), performance.now()); },
timeLog(l, ...args) {
    l = label(l);
    if(timers.has(l)) mw$.logtime(3, "time", l + ": " + (performance.now() - timers.get(l)) + " ms" + (args.length ? " " + text(args) : ""));
},
timeEnd(l) { this.timeLog(l); timers.delete(label(l)); },
clear() { }, profile() { }, profileEnd() { },
timeStamp: function(label) { if(label === undefined) label = "x"; return label.toString() + (new Date).getTime(); }
};
swpc("console", c);
})();

swpv("navigator", {})
navigator.appName = "edbrowse";
navigator["appCode Name"] = "edbrowse C/quickjs";
/* not sure what product is about */
navigator.product = "edbrowse";
navigator.productSub = "3.7";
navigator.vendor = "Karl Dahlke";
navigator.javaEnabled = eb$falsefunction;
navigator.taintEnabled = eb$falsefunction;
navigator.cookieEnabled = true;
// language is set at startup by edbrowse, and it is the only one we have
odp(navigator, "languages", {enumerable: true,
get() { return Object.freeze([this.language]); }});
navigator.onLine = true;
// Post a little data without waiting for the answer. True means it is on its way.
navigator.sendBeacon = function(url, data) {
    if(!arguments.length) throw new TypeError("Failed to execute 'sendBeacon' on 'Navigator': 1 argument required, but only 0 present.");
    const u = new URL(url, document.baseURI || location.href);
    if(u.protocol != "http:" && u.protocol != "https:")
        throw new TypeError("Failed to execute 'sendBeacon' on 'Navigator': Beacons are only supported over HTTP(S).");
    const init = {method: "POST", credentials: "include", keepalive: true};
    if(data !== undefined && data !== null) init.body = data;
    try { fetch(u.href, init).catch(eb$voidfunction); } catch(e) { return false; }
    return true;
};
navigator.mimeTypes = [];
navigator.plugins = [];
// the rest of navigator, and of course the plugins,
// must be filled in at run time based on the config file.
// This is overwritten at startup by edbrowse.
navigator.userAgent = "edbrowse/3.0.0";
// might be useful to pretend like we have low bandwidth,
// so the website doesn't send down all sorts of visual crap.
navigator.connection = {
downlink: 50,
downlinkMax: 100,
effectiveType: "2g",
rtt: 8,
saveData: false,
type: "unknown",
addEventListener: eb$voidfunction,
removeEventListener: eb$voidfunction,
};

// There's no history in edbrowse.
// Only the current file is known, hence length is 1.
swpv("history", {
length: 1,
next: "",
previous: "",
back: eb$voidfunction,
forward: eb$voidfunction,
go: eb$voidfunction,
pushState: eb$voidfunction,
replaceState: eb$voidfunction,
toString: function() {  return "Sorry, edbrowse does not maintain a browsing history."}
})

swp("CSS", mw$.CSS)
/*********************************************************************
Intl, our own, since quickjs has none.
Numbers, dates, plural rules, lists and collation, for the languages that
edbrowse itself speaks: en fr pt pl de ru it es.
The default locale is navigator.language, which comes from $LANG.
A page can ask for another locale; if it is not one of ours we fall back
to the default, as a browser does.
Dates are gregorian, and digits are latin.
Not here: RelativeTimeFormat, DisplayNames, Segmenter, Locale.
This is per window, not in shared.js, so that a page can add to it or
replace it, and so that the arrays it returns belong to the page.
*********************************************************************/
;(function() {
const sp = (s) => s.split("|");
const NB = "\u00a0", NN = "\u202f";
// Patterns: D day, M month number, MMM short name, MMMM name, MMMMn the
// nominative name where that differs, Y year, W weekday; DD MM YY two digits.
// cur: where the currency symbol goes. min2: 1234 is not grouped.
// hh: the hour has two digits on a 24 hour clock.
const LD = {
en: {dec: ".", grp: ",", pct: "%", cur: "p", and: ", and ", and2: " and ", or: ", or ", or2: " or ",
num: "{M}/{D}/{Y}", short: "{M}/{D}/{YY}", med: "{MMM} {D}, {Y}",
long: "{MMMM} {D}, {Y}", full: "{W}, {MMMM} {D}, {Y}", md: "{MMMM} {D}", my: "{MMMM} {Y}",
wmd: "{W}, {MMMM} {D}", h12: true, hh: false, join: ", ", at: " at ",
months: sp("January|February|March|April|May|June|July|August|September|October|November|December"),
mshort: sp("Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec"),
days: sp("Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday"),
dshort: sp("Sun|Mon|Tue|Wed|Thu|Fri|Sat")},
fr: {dec: ",", grp: NN, pct: NB + "%", cur: "s", sym: {USD: "$US", JPY: "JPY"}, and: " et ", and2: " et ", or: " ou ", or2: " ou ",
num: "{DD}/{MM}/{Y}", short: "{DD}/{MM}/{Y}", med: "{D} {MMM} {Y}",
long: "{D} {MMMM} {Y}", full: "{W} {D} {MMMM} {Y}", md: "{D} {MMMM}", my: "{MMMM} {Y}",
wmd: "{W} {D} {MMMM}", h12: false, hh: true, join: " ", join2: ", ", at: " à ",
months: sp("janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre"),
mshort: sp("janv.|févr.|mars|avr.|mai|juin|juil.|août|sept.|oct.|nov.|déc."),
days: sp("dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi"),
dshort: sp("dim.|lun.|mar.|mer.|jeu.|ven.|sam.")},
pt: {dec: ",", grp: ".", pct: "%", cur: "pn", sym: {USD: "US$", JPY: "JP¥"}, and: " e ", and2: " e ", or: " ou ", or2: " ou ",
num: "{DD}/{MM}/{Y}", short: "{DD}/{MM}/{Y}", med: "{D} de {MMM} de {Y}",
long: "{D} de {MMMM} de {Y}", full: "{W}, {D} de {MMMM} de {Y}", md: "{D} de {MMMM}", my: "{MMMM} de {Y}",
wmd: "{W}, {D} de {MMMM}", h12: false, hh: true, join: ", ", at: " às ",
months: sp("janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro"),
mshort: sp("jan.|fev.|mar.|abr.|mai.|jun.|jul.|ago.|set.|out.|nov.|dez."),
days: sp("domingo|segunda-feira|terça-feira|quarta-feira|quinta-feira|sexta-feira|sábado"),
dshort: sp("dom.|seg.|ter.|qua.|qui.|sex.|sáb.")},
pl: {dec: ",", grp: NB, pct: "%", cur: "s", min2: true, sym: {USD: "USD", JPY: "JPY"}, and: " i ", and2: " i ", or: " lub ", or2: " lub ",
num: "{D}.{MM}.{Y}", short: "{D}.{MM}.{Y}", med: "{D} {MMM} {Y}",
long: "{D} {MMMM} {Y}", full: "{W}, {D} {MMMM} {Y}", md: "{D} {MMMM}", my: "{MMMMn} {Y}",
wmd: "{W}, {D} {MMMM}", h12: false, hh: true, join: ", ", at: " ",
months: sp("stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|października|listopada|grudnia"),
mnom: sp("styczeń|luty|marzec|kwiecień|maj|czerwiec|lipiec|sierpień|wrzesień|październik|listopad|grudzień"),
mshort: sp("sty|lut|mar|kwi|maj|cze|lip|sie|wrz|paź|lis|gru"),
days: sp("niedziela|poniedziałek|wtorek|środa|czwartek|piątek|sobota"),
dshort: sp("niedz.|pon.|wt.|śr.|czw.|pt.|sob.")},
de: {dec: ",", grp: ".", pct: NB + "%", cur: "s", and: " und ", and2: " und ", or: " oder ", or2: " oder ",
num: "{D}.{M}.{Y}", short: "{DD}.{MM}.{YY}", med: "{DD}.{MM}.{Y}",
long: "{D}. {MMMM} {Y}", full: "{W}, {D}. {MMMM} {Y}", md: "{D}. {MMMM}", my: "{MMMM} {Y}",
wmd: "{W}, {D}. {MMMM}", h12: false, hh: true, join: ", ", at: " um ",
months: sp("Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember"),
mshort: sp("Jan.|Feb.|März|Apr.|Mai|Juni|Juli|Aug.|Sept.|Okt.|Nov.|Dez."),
days: sp("Sonntag|Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag"),
dshort: sp("So|Mo|Di|Mi|Do|Fr|Sa")},
ru: {dec: ",", grp: NB, pct: NB + "%", cur: "s", and: " и ", and2: " и ", or: " или ", or2: " или ",
num: "{DD}.{MM}.{Y}", short: "{DD}.{MM}.{Y}", med: "{D} {MMM} {Y}" + " г.",
long: "{D} {MMMM} {Y}" + " г.", full: "{W}, {D} {MMMM} {Y}" + " г.", md: "{D} {MMMM}", my: "{MMMMn} {Y}" + " г.",
wmd: "{W}, {D} {MMMM}", h12: false, hh: true, join: ", ", at: " в ",
months: sp("января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря"),
mnom: sp("январь|февраль|март|апрель|май|июнь|июль|август|сентябрь|октябрь|ноябрь|декабрь"),
mshort: sp("янв.|февр.|мар.|апр.|мая|июн.|июл.|авг.|сент.|окт.|нояб.|дек."),
days: sp("воскресенье|понедельник|вторник|среда|четверг|пятница|суббота"),
dshort: sp("вс|пн|вт|ср|чт|пт|сб")},
it: {dec: ",", grp: ".", pct: "%", cur: "s", min2: true, sym: {USD: "USD", JPY: "JPY"}, and: " e ", and2: " e ", or: " o ", or2: " o ",
num: "{DD}/{MM}/{Y}", short: "{DD}/{MM}/{YY}", med: "{D} {MMM} {Y}",
long: "{D} {MMMM} {Y}", full: "{W} {D} {MMMM} {Y}", md: "{D} {MMMM}", my: "{MMMM} {Y}",
wmd: "{W} {D} {MMMM}", h12: false, hh: true, join: ", ", at: " alle ore ",
months: sp("gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre"),
mshort: sp("gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic"),
days: sp("domenica|lunedì|martedì|mercoledì|giovedì|venerdì|sabato"),
dshort: sp("dom|lun|mar|mer|gio|ven|sab")},
es: {dec: ",", grp: ".", pct: NB + "%", cur: "s", min2: true, sym: {USD: "US$", JPY: "JPY"}, ampm: ["a. m.", "p. m."], and: " y ", and2: " y ", or: " o ", or2: " o ",
num: "{D}/{M}/{Y}", short: "{D}/{M}/{YY}", med: "{D} {MMM} {Y}",
long: "{D} de {MMMM} de {Y}", full: "{W}, {D} de {MMMM} de {Y}", md: "{D} de {MMMM}", my: "{MMMM} de {Y}",
wmd: "{W}, {D} de {MMMM}", h12: false, hh: false, join: ", ", at: " a las ",
months: sp("enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre"),
mshort: sp("ene|feb|mar|abr|may|jun|jul|ago|sept|oct|nov|dic"),
days: sp("domingo|lunes|martes|miércoles|jueves|viernes|sábado"),
dshort: sp("dom|lun|mar|mié|jue|vie|sáb")},
};
// British English, and the countries that write dates the same way
const GB = Object.assign({}, LD.en, {
num: "{DD}/{MM}/{Y}", short: "{DD}/{MM}/{Y}", med: "{D} {MMM} {Y}",
long: "{D} {MMMM} {Y}", full: "{W}, {D} {MMMM} {Y}", md: "{D} {MMMM}",
wmd: "{W} {D} {MMMM}", h12: false, hh: true, sym: {USD: "US$", JPY: "JP¥"}, ampm: ["am", "pm"],
and: " and ", or: " or ",
mshort: sp("Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept|Oct|Nov|Dec")});
const SYM = {USD: "$", EUR: "€", GBP: "£", JPY: "¥", BRL: "R$", PLN: "zł", RUB: "₽",
CAD: "CA$", AUD: "A$", MXN: "MX$", CNY: "CN¥", INR: "₹", KRW: "₩", CHF: "CHF"};
const NOFRAC = {JPY: 1, KRW: 1, CLP: 1, ISK: 1, HUF: 0, VND: 1};

// "en_US" is not a tag; "en-US" and "en-us" and "en" are.
function canon(tag) {
    if (typeof tag != "string" && !(tag && typeof tag == "object"))
        throw new TypeError("a locale is a string");
    tag = String(tag);
    if (!/^[a-z]{2,3}(-[a-z0-9]{1,8})*$/i.test(tag))
        throw new RangeError("Incorrect locale information provided");
    return tag.split("-").map((p, i) => i == 0 ? p.toLowerCase() :
    p.length == 2 ? p.toUpperCase() :
    p.length == 4 ? p[0].toUpperCase() + p.slice(1).toLowerCase() : p.toLowerCase()).join("-");
}
function list(locales) {
    if (locales === undefined) return [];
    if (typeof locales == "string") return [canon(locales)];
    if (locales === null || typeof locales != "object") throw new TypeError("locales is not a list");
    if (typeof locales[Symbol.iterator] != "function") return [canon(locales)];
    return Array.from(new Set(Array.from(locales, canon)));
}
// without the unicode extension, en-US-u-hc-h23
const bare = (tag) => tag.replace(/-u(-[a-z0-9]{2,8})+/, "");
const ours = (tag) => LD.hasOwnProperty(tag.split("-")[0]);
function fallback() {
    let tag = "en-US";
    try { tag = canon(navigator.language); } catch(e) { }
    if (tag == "en") tag = "en-US";
    return ours(tag) ? tag : "en-US";
}
function resolve(locales) {
    for (const t of list(locales)) if (ours(t)) return bare(t);
    return fallback();
}
function data(tag) {
    const p = tag.split("-");
    if (p[0] == "en" && /^(GB|IE|AU|NZ|ZA|IN)$/.test(p[p.length - 1])) return GB;
    return LD[p[0]];
}
function supportedLocalesOf(locales) { return list(locales).filter(ours); }
function opt(o, name, values, dflt) {
    let v = o[name];
    if (v === undefined) return dflt;
    v = String(v);
    if (values && values.indexOf(v) < 0)
        throw new RangeError(`Value ${v} out of range for Intl options property ${name}`);
    return v;
}
function numopt(o, name, min, max, dflt) {
    let v = o[name];
    if (v === undefined) return dflt;
    v = Number(v);
    if (!(v >= min && v <= max)) throw new RangeError(name + " value is out of range.");
    return Math.floor(v);
}
const join = (parts) => parts.map(p => p.value).join("");
// Each of these can be called with or without new.
function make(cls, args) { return new cls(...args); }

// Numbers

class NumberFormat {
    #o; #d;
    constructor(locales, options) {
        const o = options === undefined ? {} : Object(options);
        const locale = resolve(locales);
        const style = opt(o, "style", ["decimal", "percent", "currency", "unit"], "decimal");
        let currency = opt(o, "currency");
        if (currency !== undefined) {
            if (!/^[a-z]{3}$/i.test(currency)) throw new RangeError("Invalid currency code : " + currency);
            currency = currency.toUpperCase();
        }
        if (style == "currency" && !currency) throw new TypeError("Currency code is required with currency style.");
        const cfrac = NOFRAC[currency] ? 0 : 2;
        const r = {locale, numberingSystem: "latn", style};
        if (style == "currency") {
            r.currency = currency;
            r.currencyDisplay = opt(o, "currencyDisplay", ["code", "symbol", "narrowSymbol", "name"], "symbol");
        }
        r.minimumIntegerDigits = numopt(o, "minimumIntegerDigits", 1, 21, 1);
        const notation = opt(o, "notation", ["standard", "scientific", "engineering", "compact"], "standard");
        const minsd = o.minimumSignificantDigits, maxsd = o.maximumSignificantDigits;
        if (minsd !== undefined || maxsd !== undefined) {
            r.minimumSignificantDigits = numopt(o, "minimumSignificantDigits", 1, 21, 1);
            r.maximumSignificantDigits = numopt(o, "maximumSignificantDigits", r.minimumSignificantDigits, 21, 21);
        } else {
            const dmin = style == "currency" ? cfrac : 0;
            const dmax = style == "currency" ? cfrac : style == "percent" ? 0 : 3;
            let min = numopt(o, "minimumFractionDigits", 0, 100, undefined);
            let max = numopt(o, "maximumFractionDigits", 0, 100, undefined);
            if (min === undefined) min = Math.min(dmin, max === undefined ? dmin : max);
            if (max === undefined) max = Math.max(dmax, min);
            if (min > max) throw new RangeError("maximumFractionDigits value is out of range.");
            r.minimumFractionDigits = min, r.maximumFractionDigits = max;
        }
        const g = o.useGrouping;
        r.useGrouping = g === undefined ? "auto" : (g === false || g === "false") ? false : g === true ? "always" : String(g);
        r.notation = notation;
        if (notation == "compact") r.compactDisplay = opt(o, "compactDisplay", ["short", "long"], "short");
        r.signDisplay = opt(o, "signDisplay", ["auto", "never", "always", "exceptZero", "negative"], "auto");
        this.#o = r, this.#d = data(locale);
    }
    resolvedOptions() { return Object.assign({}, this.#o); }
    formatToParts(n) {
        const o = this.#o, d = this.#d, parts = [];
        let x = typeof n == "bigint" ? Number(n) : Number(n);
        const neg = x < 0 || Object.is(x, -0);
        x = Math.abs(x);
        let digits = [], suffix = "";
        if (isNaN(x)) digits.push({type: "nan", value: "NaN"});
        else if (x == Infinity) digits.push({type: "infinity", value: "∞"});
        else {
            if (o.style == "percent") x *= 100;
            let min = o.minimumFractionDigits, max = o.maximumFractionDigits;
            // 1.2K and 12K and 123K, in English only; other languages get the whole number
            if (o.notation == "compact" && d === LD.en || o.notation == "compact" && d === GB) {
                const k = x >= 1e12 ? 4 : x >= 1e9 ? 3 : x >= 1e6 ? 2 : x >= 1e3 ? 1 : 0;
                if (k) {
                    x /= Math.pow(1000, k), suffix = " KMBT"[k];
                    min = 0, max = x < 10 ? 1 : 0;
                    if (Number(x.toFixed(max)) >= 1000 && k < 4) x /= 1000, suffix = " KMBT"[k + 1], max = 1;
                } else min = 0, max = 0;
            }
            if (o.maximumSignificantDigits !== undefined) {
                if (x) {
                    x = Number(x.toPrecision(o.maximumSignificantDigits));
                    const e = Math.floor(Math.log10(x));
                    max = Math.max(0, Math.min(100, o.maximumSignificantDigits - 1 - e));
                    min = Math.max(0, Math.min(max, o.minimumSignificantDigits - 1 - e));
                } else min = o.minimumSignificantDigits - 1, max = min;
            }
            let s = x < 1e21 ? x.toFixed(max) : BigInt(x).toString();
            let [ip, fp = ""] = s.split(".");
            while (fp.length > min && fp.endsWith("0")) fp = fp.slice(0, -1);
            ip = ip.padStart(o.minimumIntegerDigits, "0");
            let grouped = o.useGrouping !== false && ip.length > 3;
            if (grouped && ip.length == 4 && (d.min2 || o.useGrouping == "min2") && o.useGrouping != "always") grouped = false;
            if (grouped) {
                const head = ip.length % 3 || 3;
                digits.push({type: "integer", value: ip.slice(0, head)});
                for (let i = head; i < ip.length; i += 3)
                    digits.push({type: "group", value: d.grp}, {type: "integer", value: ip.slice(i, i + 3)});
            } else digits.push({type: "integer", value: ip});
            if (fp) digits.push({type: "decimal", value: d.dec}, {type: "fraction", value: fp});
            if (suffix) digits.push({type: "compact", value: suffix});
        }
        const zero = !neg && x == 0 || isNaN(x);
        const sd = o.signDisplay;
        if (neg && sd != "never" && !(sd == "exceptZero" && x == 0) && !(sd == "negative" && x == 0))
            parts.push({type: "minusSign", value: "-"});
        else if (!neg && (sd == "always" || sd == "exceptZero" && !zero))
            parts.push({type: "plusSign", value: "+"});
        let sym;
        if (o.style == "currency")
            sym = o.currencyDisplay == "code" || o.currencyDisplay == "name" ? o.currency :
            (d.sym && d.sym[o.currency] || SYM[o.currency] || o.currency);
        if (sym && d.cur[0] == "p") {
            parts.push({type: "currency", value: sym});
            if (d.cur == "pn" || o.currencyDisplay == "code" || /[A-Za-z]$/.test(sym) && sym.length > 2)
                parts.push({type: "literal", value: NB});
        }
        parts.push(...digits);
        if (o.style == "percent") {
            if (d.pct.length > 1) parts.push({type: "literal", value: d.pct[0]});
            parts.push({type: "percentSign", value: "%"});
        }
        if (sym && d.cur[0] == "s")
            parts.push({type: "literal", value: NB}, {type: "currency", value: sym});
        return parts;
    }
    format(n) { return join(this.formatToParts(n)); }
}

// Dates

// our own zone, like America/Denver; this comes from the system
// If it has no name, as when TZ=EST5EDT, then Etc/GMT+5 says as much as we know.
function localZone() {
    const z = eb$timezone();
    if (z) return z;
    const m = new Date().getTimezoneOffset();
    return m && m % 60 == 0 ? "Etc/GMT" + (m > 0 ? "+" : "-") + Math.abs(m) / 60 : "UTC";
}
const isUTC = (z) => /^(utc|gmt|etc\/utc|etc\/gmt|z)$/i.test(z);
// minutes east of Greenwich, for this zone at this time
function offset(zone, local, ms) {
    if (local) return -new Date(ms).getTimezoneOffset();
    if (isUTC(zone)) return 0;
    const m = eb$tzoffset(zone, ms);
    return m === null ? 0 : m;
}
function gmt(minutes) {
    if (!minutes) return "UTC";
    const a = Math.abs(minutes), h = Math.floor(a / 60), m = a % 60;
    return "GMT" + (minutes < 0 ? "-" : "+") + h + (m ? ":" + String(m).padStart(2, "0") : "");
}
const STYLES = ["full", "long", "medium", "short"];
const DFIELDS = ["weekday", "year", "month", "day"], TFIELDS = ["hour", "minute", "second"];

class DateTimeFormat {
    #o; #d; #local; #padh;
    // need: "date", "time" or "any"; dflt: "date", "time" or "all".
    // These are for Date.toLocaleString and friends.
    constructor(locales, options, need = "any", dflt = "date") {
        const o = options === undefined ? {} : Object(options);
        const locale = resolve(locales);
        const r = {locale, calendar: "gregory", numberingSystem: "latn"};
        let zone = o.timeZone;
        this.#local = zone === undefined;
        if (zone === undefined) zone = localZone();
        else {
            zone = String(zone);
            if (isUTC(zone)) zone = "UTC";
            else if (eb$tzoffset(zone, 0) === null)
                throw new RangeError("Invalid time zone specified: " + zone);
        }
        r.timeZone = zone;
        if (o.hour12 !== undefined) r.hour12 = !!o.hour12;
        else {
            const hc = opt(o, "hourCycle", ["h11", "h12", "h23", "h24"]);
            if (hc) r.hour12 = hc == "h11" || hc == "h12";
        }
        const names = ["narrow", "short", "long"], nums = ["2-digit", "numeric"];
        r.weekday = opt(o, "weekday", names);
        r.year = opt(o, "year", nums);
        r.month = opt(o, "month", nums.concat(names));
        r.day = opt(o, "day", nums);
        r.hour = opt(o, "hour", nums);
        r.minute = opt(o, "minute", nums);
        r.second = opt(o, "second", nums);
        r.timeZoneName = opt(o, "timeZoneName", ["short", "long", "shortOffset", "longOffset", "shortGeneric", "longGeneric"]);
        r.dateStyle = opt(o, "dateStyle", STYLES);
        r.timeStyle = opt(o, "timeStyle", STYLES);
        const hasd = DFIELDS.some(f => r[f]), hast = TFIELDS.some(f => r[f]);
        // 09:07 for a time style or the default time, but 9:07 for hour: "numeric"
        this.#padh = !r.hour;
        if ((r.dateStyle || r.timeStyle) && (hasd || hast || r.timeZoneName))
            throw new TypeError("Can't set option when dateStyle or timeStyle is used");
        if (!r.dateStyle && !r.timeStyle) {
            const wantd = need == "date" ? !hasd : need == "any" ? !hasd && !hast : false;
            const wantt = need == "time" ? !hast : false;
            if (wantd && dflt != "time" || need == "any" && !hasd && !hast && dflt == "all")
                r.year = r.month = r.day = "numeric";
            if (wantt && dflt != "date" || need == "any" && !hasd && !hast && dflt == "all")
                r.hour = r.minute = r.second = "numeric";
            if (need == "any" && !hasd && !hast && dflt == "time") {
                r.hour = r.minute = r.second = "numeric";
                delete r.year, delete r.month, delete r.day;
            }
        }
        for (const k in r) if (r[k] === undefined) delete r[k];
        this.#o = r, this.#d = data(locale);
    }
    resolvedOptions() { return Object.assign({}, this.#o); }
    #datePattern() {
        const o = this.#o, d = this.#d;
        if (o.dateStyle) return d[{full: "full", long: "long", medium: "med", short: "short"}[o.dateStyle]];
        const w = o.weekday, y = o.year, m = o.month, dd = o.day;
        if (!w && !y && !m && !dd) return "";
        let p;
        if (m == "long" || m == "short" || m == "narrow") {
            if (dd && y) p = w ? d.full : d.long;
            else if (dd) p = w ? d.wmd : d.md;
            else if (y) p = d.my;
            else p = "{MMMMn}";
            if (m != "long") {
                // with a short month, the medium date if that has a month name
                if (dd && y && !w && /MMM/.test(d.med)) p = d.med;
                else p = p.replace(/MMMMn?/g, "MMM");
            }
        } else if (!y && !m && !dd) p = "{W}";
        else {
            // the numeric pattern, less the pieces that were not asked for
            const want = {D: dd, DD: dd, M: m, MM: m, Y: y, YY: y};
            p = "";
            for (const t of d.num.matchAll(/([^{}]*)\{(\w+)\}/g))
                if (want[t[2]]) p += (p ? t[1] : "") + "{" + t[2] + "}";
            if (w) p = "{W}, " + p;
        }
        if (w && w != "long") p = p.replace("{W}", "{w}");
        if (dd == "2-digit") p = p.replace("{D}", "{DD}");
        if (m == "2-digit") p = p.replace("{M}", "{MM}");
        if (y == "2-digit") p = p.replace("{Y}", "{YY}");
        return p;
    }
    formatToParts(date) {
        const o = this.#o, d = this.#d;
        const ms = date === undefined ? Date.now() : Number(date);
        if (isNaN(ms) || Math.abs(ms) > 8.64e15) throw new RangeError("Invalid time value");
        const off = offset(o.timeZone, this.#local, ms);
        const t = new Date(ms + off * 60000);
        const two = (n) => String(n).padStart(2, "0");
        const Y = t.getUTCFullYear(), M = t.getUTCMonth(), D = t.getUTCDate(), wd = t.getUTCDay();
        const parts = [];
        const lit = (s) => {
            if (!s) return;
            const l = parts[parts.length - 1];
            if (l && l.type == "literal") l.value += s;
            else parts.push({type: "literal", value: s});
        };
        const tokens = {
            D: ["day", String(D)], DD: ["day", two(D)],
            M: ["month", String(M + 1)], MM: ["month", two(M + 1)],
            MMM: ["month", d.mshort[M]], MMMM: ["month", d.months[M]],
            MMMMn: ["month", (d.mnom || d.months)[M]],
            Y: ["year", String(Y)], YY: ["year", two(Math.abs(Y) % 100)],
            W: ["weekday", d.days[wd]], w: ["weekday", d.dshort[wd]]};
        const dp = this.#datePattern();
        let last = 0;
        for (const m of dp.matchAll(/\{(\w+)\}/g)) {
            lit(dp.slice(last, m.index));
            parts.push({type: tokens[m[1]][0], value: tokens[m[1]][1]});
            last = m.index + m[0].length;
        }
        lit(dp.slice(last));
        const ts = o.timeStyle;
        const wanth = ts || o.hour, wantm = ts || o.minute, wants = ts ? ts != "short" : o.second;
        if (wanth || wantm || wants) {
            if (dp) lit(o.dateStyle == "long" || o.dateStyle == "full" ? d.at :
            /MMM/.test(dp) && d.join2 ? d.join2 : d.join);
            const h12 = o.hour12 !== undefined ? o.hour12 : d.h12;
            const h = t.getUTCHours();
            let first = true;
            if (wanth) {
                let hs = h12 ? String((h + 11) % 12 + 1) : String(h);
                if (o.hour == "2-digit" || !h12 && d.hh && this.#padh && (wantm || wants)) hs = two(hs);
                parts.push({type: "hour", value: hs}), first = false;
            }
            if (wantm) {
                if (!first) lit(":");
                const m = t.getUTCMinutes();
                parts.push({type: "minute", value: first && o.minute != "2-digit" ? String(m) : two(m)}), first = false;
            }
            if (wants) {
                if (!first) lit(":");
                const s = t.getUTCSeconds();
                parts.push({type: "second", value: first && o.second != "2-digit" ? String(s) : two(s)});
            }
            if (wanth && h12) {
                lit(" ");
                parts.push({type: "dayPeriod", value: (d.ampm || ["AM", "PM"])[h < 12 ? 0 : 1]});
            }
        }
        if (o.timeZoneName || ts == "long" || ts == "full") {
            lit(" ");
            parts.push({type: "timeZoneName", value: gmt(off)});
        }
        return parts;
    }
    format(date) { return join(this.formatToParts(date)); }
    formatRange(a, b) { return this.format(a) + " – " + this.format(b); }
}

// Plural rules, cardinal and ordinal

const PLURAL = {
    en: (n, i, v) => i == 1 && !v ? "one" : "other",
    de: (n, i, v) => i == 1 && !v ? "one" : "other",
    it: (n, i, v) => i == 1 && !v ? "one" : i && !(i % 1e6) && !v ? "many" : "other",
    es: (n, i, v) => n == 1 ? "one" : i && !(i % 1e6) && !v ? "many" : "other",
    fr: (n, i, v) => i == 0 || i == 1 ? "one" : i && !(i % 1e6) && !v ? "many" : "other",
    pt: (n, i, v) => i == 0 || i == 1 ? "one" : i && !(i % 1e6) && !v ? "many" : "other",
    pl: (n, i, v) => v ? "other" : i == 1 ? "one" :
        i % 10 >= 2 && i % 10 <= 4 && !(i % 100 >= 12 && i % 100 <= 14) ? "few" : "many",
    ru: (n, i, v) => v ? "other" : i % 10 == 1 && i % 100 != 11 ? "one" :
        i % 10 >= 2 && i % 10 <= 4 && !(i % 100 >= 12 && i % 100 <= 14) ? "few" : "many",
};
const ORDINAL = {
    en: (n) => n % 10 == 1 && n % 100 != 11 ? "one" : n % 10 == 2 && n % 100 != 12 ? "two" :
        n % 10 == 3 && n % 100 != 13 ? "few" : "other",
    fr: (n) => n == 1 ? "one" : "other",
    it: (n) => n == 8 || n == 11 || n == 80 || n == 800 ? "many" : "other",
};
const CATS = {en: ["one", "other"], de: ["one", "other"], it: ["one", "many", "other"],
es: ["one", "many", "other"], fr: ["one", "many", "other"], pt: ["one", "many", "other"],
pl: ["one", "few", "many", "other"], ru: ["one", "few", "many", "other"]};
const OCATS = {en: ["one", "two", "few", "other"], fr: ["one", "other"], it: ["many", "other"]};

class PluralRules {
    #o; #lang;
    constructor(locales, options) {
        const o = options === undefined ? {} : Object(options);
        const locale = resolve(locales);
        this.#lang = locale.split("-")[0];
        this.#o = {locale, type: opt(o, "type", ["cardinal", "ordinal"], "cardinal"),
        minimumIntegerDigits: 1, minimumFractionDigits: 0, maximumFractionDigits: 3};
    }
    resolvedOptions() {
        const r = Object.assign({}, this.#o);
        r.pluralCategories = (r.type == "ordinal" ? OCATS[this.#lang] || ["other"] : CATS[this.#lang]).slice();
        return r;
    }
    select(n) {
        n = Math.abs(Number(n));
        if (!isFinite(n)) return "other";
        const i = Math.floor(n), v = n != i;
        if (this.#o.type == "ordinal") return v || !ORDINAL[this.#lang] ? "other" : ORDINAL[this.#lang](n);
        return PLURAL[this.#lang](n, i, v);
    }
}

// Lists: a, b, and c

class ListFormat {
    #o; #d;
    constructor(locales, options) {
        const o = options === undefined ? {} : Object(options);
        const locale = resolve(locales);
        this.#o = {locale, type: opt(o, "type", ["conjunction", "disjunction", "unit"], "conjunction"),
        style: opt(o, "style", ["long", "short", "narrow"], "long")};
        this.#d = data(locale);
    }
    resolvedOptions() { return Object.assign({}, this.#o); }
    formatToParts(items) {
        const a = Array.from(items, (x) => { if (typeof x != "string") throw new TypeError("not a string"); return x; });
        const d = this.#d, t = this.#o.type, parts = [];
        const last = t == "unit" ? ", " : t == "disjunction" ? d.or : d.and;
        const pair = t == "unit" ? ", " : t == "disjunction" ? d.or2 : d.and2;
        a.forEach((x, i) => {
            if (i) parts.push({type: "literal", value: a.length == 2 ? pair : i == a.length - 1 ? last : ", "});
            parts.push({type: "element", value: x});
        });
        return parts;
    }
    format(items) { return join(this.formatToParts(items)); }
}

// Collation, by way of localeCompare, which is all quickjs gives us.

class Collator {
    #o;
    constructor(locales, options) {
        const o = options === undefined ? {} : Object(options);
        this.#o = {locale: resolve(locales), usage: opt(o, "usage", ["sort", "search"], "sort"),
        sensitivity: opt(o, "sensitivity", ["base", "accent", "case", "variant"], "variant"),
        ignorePunctuation: !!o.ignorePunctuation, collation: "default",
        numeric: !!o.numeric, caseFirst: opt(o, "caseFirst", ["upper", "lower", "false"], "false")};
        // compare is a bound function, as it is passed to sort()
        const c = this;
        Object.defineProperty(this, "compare", {value: (a, b) => c.#cmp(String(a), String(b)), configurable: true});
    }
    resolvedOptions() { return Object.assign({}, this.#o); }
    #fold(s) {
        const k = this.#o.sensitivity;
        if (k == "base" || k == "case") s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (k == "base" || k == "accent") s = s.toLowerCase();
        if (this.#o.ignorePunctuation) s = s.replace(/[\p{P}\s]/gu, "");
        return s;
    }
    #cmp(a, b) {
        a = this.#fold(a), b = this.#fold(b);
        if (this.#o.numeric) {
            // runs of digits compare as numbers
            const x = a.split(/(\d+)/), y = b.split(/(\d+)/);
            for (let i = 0; i < x.length && i < y.length; ++i) {
                let r;
                if (i % 2) r = Number(x[i]) - Number(y[i]);
                else r = x[i].localeCompare(y[i]);
                if (r) return r < 0 ? -1 : 1;
            }
            return x.length == y.length ? 0 : x.length < y.length ? -1 : 1;
        }
        // letters first, whatever their accents or case; then accents; then case
        const strip = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const x = strip(a).toLowerCase(), y = strip(b).toLowerCase();
        if (x != y) return x < y ? -1 : 1;
        const x2 = a.toLowerCase(), y2 = b.toLowerCase();
        if (x2 != y2) return x2 < y2 ? -1 : 1;
        // lower case before upper
        return a == b ? 0 : a > b ? -1 : 1;
    }
}

// The window's Intl. A function that can be called without new still
// makes an instance of its class, and instanceof works either way.
const Intl = {};
const classes = {NumberFormat, DateTimeFormat, PluralRules, ListFormat, Collator};
for (const name in classes) {
    const cls = classes[name];
    const f = function(locales, options) {
        if (!new.target && (name == "PluralRules" || name == "ListFormat"))
            throw new TypeError(`Constructor Intl.${name} requires 'new'`);
        return new cls(locales, options);
    };
    odp(f, "name", {value: name});
    odp(f, "length", {value: 0});
    f.prototype = cls.prototype;
    odp(cls.prototype, "constructor", {value: f, writable: true, configurable: true});
    odp(cls.prototype, Symbol.toStringTag, {value: "Intl." + name, configurable: true});
    odp(f, "supportedLocalesOf", {value: supportedLocalesOf, writable: true, configurable: true});
    sfts(f);
    odp(Intl, name, {value: f, writable: true, configurable: true});
}
odp(Intl, "getCanonicalLocales", {value: list, writable: true, configurable: true});

// A locale taken apart: language, script, region.
// The likely script and region are known only for our eight languages.
const likely = {en: "Latn-US", fr: "Latn-FR", pt: "Latn-BR", pl: "Latn-PL",
de: "Latn-DE", ru: "Cyrl-RU", it: "Latn-IT", es: "Latn-ES"};
const localekeys = ["calendar", "collation", "hourCycle", "caseFirst", "numeric", "numberingSystem"];
class Locale {
    constructor(tag, options) {
        if (tag instanceof Locale) tag = tag.toString();
        if (typeof tag != "string") throw new TypeError("First argument to Intl.Locale constructor can't be empty or missing");
        const m = tag.match(/^([a-z]{2,3})(?:[-_]([a-z]{4}))?(?:[-_]([a-z]{2}|\d{3}))?(?:[-_].*)?$/i);
        if (!m) throw new RangeError("Incorrect locale information provided");
        let lang = m[1].toLowerCase(), script = m[2], region = m[3];
        const o = (typeof options == "object" && options) || {};
        if (o.language) lang = ("" + o.language).toLowerCase();
        if (o.script) script = "" + o.script;
        if (o.region) region = "" + o.region;
        if (script) script = script[0].toUpperCase() + script.slice(1).toLowerCase();
        if (region) region = region.toUpperCase();
        const put = (k, v) => odp(this, k, {value: v, enumerable: true, configurable: true});
        put("language", lang); put("script", script); put("region", region);
        put("baseName", [lang, script, region].filter((x) => x).join("-"));
        for (const k of localekeys) put(k, o[k] === undefined ? undefined : k == "numeric" ? !!o[k] : "" + o[k]);
    }
    toString() { return this.baseName; }
    maximize() {
        const l = likely[this.language];
        if (!l) return new Locale(this.baseName);
        const [s, r] = l.split("-");
        return new Locale([this.language, this.script || s, this.region || r].join("-"));
    }
    minimize() {
        const l = likely[this.language];
        if (!l) return new Locale(this.baseName);
        const [s, r] = l.split("-");
        const script = this.script && this.script != s ? this.script : "";
        const region = this.region && (this.region != r || script) ? this.region : "";
        return new Locale([this.language, script, region].filter((x) => x).join("-"));
    }
}
odp(Locale.prototype, Symbol.toStringTag, {value: "Intl.Locale", configurable: true});
sfts(Locale);
odp(Intl, "Locale", {value: Locale, writable: true, configurable: true});

// Cut text into letters, words or sentences. This follows simple rules,
// not the full Unicode ones, but it is right for ordinary western text.
const cutters = {
    // a character with the marks and joiners that ride along with it
    grapheme: /\r\n|(?:\p{RI}\p{RI}|.)(?:[\p{M}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]|(?<=\u200d).)*/gsu,
    // a run of letters and digits, with ' or . or , inside, or else one other character
    word: /[\p{L}\p{N}_]+(?:['’.,:][\p{L}\p{N}_]+)*|\r\n|[ \t\u00a0]+|./gsu,
    // up to the end punctuation, and the space that follows it
    sentence: /.+?(?:[.!?]+["'”’)\]]*(?:\s+|$)|\n+\s*|$)/gsu
};
class Segments {
    #text; #gran;
    constructor(text, gran) { this.#text = text; this.#gran = gran; }
    *[Symbol.iterator]() {
        const re = new RegExp(cutters[this.#gran]);
        let m;
        while ((m = re.exec(this.#text))) {
            if (!m[0]) { ++re.lastIndex; continue; }
            const o = {segment: m[0], index: m.index, input: this.#text};
            if (this.#gran == "word") o.isWordLike = /[\p{L}\p{N}]/u.test(m[0]);
            yield o;
        }
    }
    containing(i) {
        i = Math.trunc(+i) || 0;
        if (i < 0 || i >= this.#text.length) return undefined;
        for (const o of this) if (i < o.index + o.segment.length) return o;
    }
}
class Segmenter {
    #loc; #gran;
    constructor(locales, options) {
        this.#loc = resolve(locales);
        const g = options && options.granularity;
        this.#gran = g === undefined ? "grapheme" : "" + g;
        if (!cutters[this.#gran]) throw new RangeError("Value " + g + " out of range for Intl.Segmenter options property granularity");
    }
    segment(text) { return new Segments("" + text, this.#gran); }
    resolvedOptions() { return {locale: this.#loc, granularity: this.#gran}; }
    static supportedLocalesOf(l, o) { return supportedLocalesOf(l, o); }
}
odp(Segmenter.prototype, Symbol.toStringTag, {value: "Intl.Segmenter", configurable: true});
sfts(Segmenter);
odp(Intl, "Segmenter", {value: Segmenter, writable: true, configurable: true});

// What we support, which is not much beyond the western calendar and digits.
// Time zones are whatever the system has.
const currencies = ["AUD", "BRL", "CAD", "CHF", "CNY", "EUR", "GBP", "INR", "JPY",
"MXN", "PLN", "RUB", "USD"];
odp(Intl, "supportedValuesOf", {value: function(key) {
    switch ("" + key) {
    case "calendar": return ["gregory"];
    case "collation": return ["default"];
    case "currency": return currencies.slice();
    case "numberingSystem": return ["latn"];
    case "unit": return [];
    case "timeZone": {
        const a = [];
        for (const line of (eb$zonelist() || "").split("\n")) {
            const f = line.split("\t");
            if (line[0] != "#" && f[2]) a.push(f[2]);
        }
        if (!a.length) a.push(localZone());
        return Array.from(new Set(a)).sort();
    }
    }
    throw new RangeError("Invalid key : " + key);
}, writable: true, configurable: true});
odp(Intl, Symbol.toStringTag, {value: "Intl", configurable: true});
odp(window, "Intl", {value: Intl, writable: true, configurable: true});

// Numbers and dates of this window print themselves the same way.
odp(Number.prototype, "toLocaleString", {value: function(locales, options) {
    return new NumberFormat(locales, options).format(this.valueOf());
}, writable: true, configurable: true});
odp(BigInt.prototype, "toLocaleString", {value: function(locales, options) {
    return new NumberFormat(locales, options).format(this.valueOf());
}, writable: true, configurable: true});
const datemethod = (need, dflt) => function(locales, options) {
    if (isNaN(this.getTime())) return "Invalid Date";
    return new DateTimeFormat(locales, options, need, dflt).format(this);
};
odp(Date.prototype, "toLocaleString", {value: datemethod("any", "all"), writable: true, configurable: true});
odp(Date.prototype, "toLocaleDateString", {value: datemethod("date", "date"), writable: true, configurable: true});
odp(Date.prototype, "toLocaleTimeString", {value: datemethod("time", "time"), writable: true, configurable: true});
})();

// Some members under document that are shorthand for getElementsByTagName
sdp("links", document.getElementsByTagName("a|area"))
sdp("forms", document.getElementsByTagName("form"))
sdp("scripts", document.getElementsByTagName("script"))
sdp("images", document.getElementsByTagName("img"))
sdp("styleSheets", [])

swpc("frames$2", []);
swpv("frames", {})
odp(frames, "length", {get:function(){return frames$2.length}})
odp(window, "length", {get:function(){return frames$2.length},enumerable:true})

// pending jobs, mostly to debug promise functions.
swp("$pjobs", [])
swp("$pjobsa", [])
swpc("promiseCatchFunctionNative", eb$voidfunction)
swp("promiseCatchFunction", function(e) {
// use alert 3 so this will fold into the debug stream,  db>debug.log
alert3("promise catch function called")
alert3("promise error");
alert3(e);
alert3(e.stack);
// call the original native catch function, which sets up for
// promise.catch(), which the web page may be expecting.
return promiseCatchFunctionNative(e);
})
/*********************************************************************
This is a special routine for textarea.innerHTML = "some html text";
I assume, with very little data to go on, that the html is rendered
in some fashion, i.e. turned into text, then pushed into the text area.
This is just a first step. If there is a text node below then I
cross that over to textarea.value. If it's anything more complicated
than that, I throw up my hands and give up.
Yes, I found this in the real world when trying to unsubscribe from
	https://www.credomobile.com
I remove the textNode below, because it would be rendered by edbrowse,
and the text that was just put in the buffer would also be on the main page.
Note the chain of setters.
Javascript calls innerHTML, which is a setter written in C.
That calls this routine, which pushes the rendered string into value,
which is another setter, writtten in C.
If all this works I'll be amazed.
*********************************************************************/

// the performance registry
swp("pf$registry", {mark:{},measure:{},measure0:{},resourceTiming:{}})
odp(pf$registry, "measure0", {enumerable:false});
swpv("Performance", function(){})
Performance.prototype = {
// timeOrigin is the start time of this window, I guess
timeOrigin: Date.now(),
now:function(){ return Date.now()},
mark: function(name) { pf$registry.mark[name] = Date.now()},
clearMarks: function(e) { var m = pf$registry.mark; if(e) delete m[e]; else for(var i in m) delete m[i];},
measure:function(name,s,e) { var m = pf$registry.mark,  n = m[s] && m[e] ? m[e]-m[s] : 0; pf$registry.measure[name] = n; pf$registry.measure0[name] = this.now();},
clearMeasures: function(e) { var m = pf$registry.measure, m0 = pf$registry.measure0; if(e) delete m[e],delete m0[e]; else for(var i in m) delete m[i],delete m0[i];},
clearResourceTimings: function(e) { var m = pf$registry.resourceTiming; if(e) delete m[e]; else for(var i in m) delete m[i];},
getEntriesByType:function(type){var top = pf$registry[type];
var list = []; if(!top) return list;
for(var i in top) list.push({name:i, entryType:type, timeStamp:(type==="measure"?pf$registry.measure0[i]:top[i]), duration:(type==="measure"?top[i]:0)})
mw$.sortTime(list);
return list;
},
getEntriesByName:function(name,type){
var list = [];
if(type) {
var top = pf$registry[type];
if(top && top[name])
list.push({name:name, entryType:type, timeStamp:(type==="measure"?pf$registry.measure0[name]:top[name]), duration:(type==="measure"?top[name]:0)})
} else {
for(type in pf$registry) {
var m = pf$registry[type];
if(m[name])
list.push({name:name, entryType:type, timeStamp:(type==="measure"?pf$registry.measure0[name]:m[name]), duration:(type==="measure"?m[name]:0)})
}
mw$.sortTime(list);
}
return list;
},
getEntries:function(){
var list = [], r = pf$registry;
for(var type in r) {
var m = r[type];
for(var i in m) list.push({name:i, entryType:type, timeStamp:(type==="measure"?r.measure0[i]:m[i]), duration:(type==="measure"?m[i]:0)})
}
mw$.sortTime(list);
return list;
},
// at least have the object, even if it doesn't have any timestamps in it
timing:{navigationStart:0},
}
odp(window, "performance", {get: function(){return new Performance}});

// No performance entry types are observed yet, but scripts can construct
// an observer and request unsupported types without interrupting execution.
class PerformanceObserver
{
    #observerType;
    static #supportedEntryTypes = Object.freeze([]);

    constructor(callback)
    {
        if(typeof callback != "function")
            throw new TypeError("PerformanceObserver callback is not callable");
    }

    static get supportedEntryTypes() { return this.#supportedEntryTypes; }

    observe(options = {})
    {
        if(options === null) options = {};
        if(typeof options != "object" && typeof options != "function")
            throw new TypeError("PerformanceObserver options is not a dictionary");
        let entryTypes = options.entryTypes;
        let type = options.type;
        const buffered = options.buffered;
        const durationThreshold = options.durationThreshold;
        if(entryTypes !== undefined) {
            if(entryTypes === null ||
            typeof entryTypes[Symbol.iterator] != "function" ||
            typeof entryTypes == "string")
                throw new TypeError("entryTypes is not a sequence");
            entryTypes = Array.from(entryTypes, t => {
                if(typeof t == "symbol") throw new TypeError("invalid entry type");
                return String(t);
            });
        }
        if(type !== undefined) {
            if(typeof type == "symbol") throw new TypeError("invalid entry type");
            type = String(type);
        }
        if(entryTypes === undefined && type === undefined)
            throw new TypeError("entryTypes or type is required");
        if(entryTypes !== undefined && entryTypes.length && (type !== undefined ||
        buffered !== undefined || durationThreshold !== undefined))
            throw new TypeError("entryTypes cannot be combined with other options");
        const mode = entryTypes === undefined ? "single" : "multiple";
        if(this.#observerType && this.#observerType != mode)
            throw new DOMException("cannot change observation mode",
                "InvalidModificationError");
        this.#observerType = mode;
        // All requested types are unsupported. There is nothing to register.
    }

    disconnect() {}
    takeRecords() { return []; }
}
swc(PerformanceObserver);

// Range is here as a placeholder and to remind us there's a whole
// world of nontrivial stuff to implement here.
class AbstractRange
{
}
swc(AbstractRange);

class Range extends AbstractRange
{
    constructor() {
        super();
        // the range is the half-open interval [start,end)
        // thus the initial range is nothing
        this.start0 = this.end0 = document;
        this.start1 = this.end1 = 0;
        this.setanc(document);
    }

    setanc(a)
    {
        if(a == this.anc) return; // no change
        if(this.anc) this.clearanc();
        if(!a.range$set) a.range$set = new Set;
// Use a weak reference, so we can clean things up when the range is freed
        this.weak = new WeakRef(this);
/* The documantation says I can call register(target, help-value, target),
then unregister(target) later, where target stands in for the token.
This doesn't work in quickjs.
The token has to be separate from the target. So I create one. */
        this.token = {};
        Range.registry.register(this, a, this.token);
        a.range$set.add(this.weak);
        this.anc = a;
    }

    clearanc()
    {
        if(!this.anc) return;
        Range.registry.unregister(this.token);
        const s = this.anc.range$set;
        if(s) {
            s.delete(this.weak);
            if(!s.size) delete this.anc.range$set;
        }
        this.anc = null;
        delete this.weak;
        delete this.token;
    }

    static {
        const tp = this.prototype;
        tp.START_TO_START = 0;
        tp.START_TO_END = 1;
        tp.END_TO_END = 2;
        tp.END_TO_START = 3;
    }

    get commonAncestorContainer() { return this.anc; }

    deriveAncestor()
    {
// the common ancestor doesn't depend on the offsets, and we don't have to call
// normal$ize(), or unnormal$ize() at the end.
        let anc = null;
        let y = this.start0, z = this.end0, t, o;
        if(!y || !z) return anc;
        if(y == z) {
            // only a problem if offsets are out of order
            if(this.start1 <= this.end1) anc = y;
            return anc;
        }
        const result = {};
        Node.commonAncestor(y, z, result);
        if(!result.root) return anc; // disconnected
        anc = result.root;
        const i = result.i, j = result.j;
        const py = result.py, pz = result.pz;
        // make sure the points aren't out of order.
        if(i && j) {
            y = py[i-1], z =pz[j-1];
            for(t = y.nextSibling; t; t = t.nextSibling)
                if(t == z) return anc;
            return null;
        }
        // Exactly one of the boundary points is the ancestor,
        // the other is below it.
        // Could be out of order depending on the offset of the ancestor.
        if(!i) { // start is the ancestor
            o = this.start1;
            if(o >= anc.childNodes.length) return null;
            if(o <= 1) return anc;
            y = anc.childNodes[o], z = pz[j-1];
        } else { // end is the ancestor
            o = this.end1;
            if(o == 0) return null;
            if(o >= anc.childNodes.length) return anc;
            y = py[i-1], z = anc.childNodes[o];
        }
        if(y == z) return anc;
        for(t = y.nextSibling; t; t = t.nextSibling)
            if(t == z) return anc;
        return null;
    }

    setStart(n, offset) {
        if(!n) return;
        this.start0 = n, this.start1 = offset;
        let anc = this.deriveAncestor();
        // if no ancestor then collapse back to start.
        if(!anc) this.end0 = n, this.end1 = offset, anc = n;
        this.setanc(anc);
    }

    setEnd(n, offset) {
        if(!n) return;
        this.end0 = n, this.end1 = offset;
        let anc = this.deriveAncestor();
        // if no ancestor then collapse back to end.
        if(!anc) this.start0 = n, this.start1 = offset, anc = n;
        this.setanc(anc);
    }

    setStartBefore(n) {
        if(!n) return;
        const p = n.parentNode;
        if(!p) { const e = new Error("missing parent"); e.code = e.INVALID_NODE_TYPE_ERR; throw e; }
        let i;
        for(i = 0; i < p.childNodes.length; ++i)
            if(p.childNodes[i] == n) break;
        if(i < p.childNodes.length) this.setStart(p, i);
    }

    setStartAfter(n) {
        if(!n) return;
        const p = n.parentNode;
        if(!p) { const e = new Error("missing parent"); e.code = e.INVALID_NODE_TYPE_ERR; throw e; }
        let i;
        for(i = 0; i < p.childNodes.length; ++i)
            if(p.childNodes[i] == n) break;
        if(i < p.childNodes.length) this.setStart(p, i + 1);
    }

    setEndBefore(n) {
        if(!n) return;
        const p = n.parentNode;
        if(!p) { const e = new Error("missing parent"); e.code = e.INVALID_NODE_TYPE_ERR; throw e; }
        let i;
        for(i = 0; i < p.childNodes.length; ++i)
            if(p.childNodes[i] == n) break;
        if(i < p.childNodes.length) this.setEnd(p, i);
    }

    setEndAfter(n) {
        if(!n) return;
        const p = n.parentNode;
        if(!p) { const e = new Error("missing parent"); e.code = e.INVALID_NODE_TYPE_ERR; throw e; }
        let i;
        for(i = 0; i < p.childNodes.length; ++i)
            if(p.childNodes[i] == n) break;
        if(i < p.childNodes.length) this.setEnd(p, i + 1);
    }

    selectNode(n) {
        if(!n) return;
        const p = n.parentNode;
        if(!p) { const e = new Error("missing parent"); e.code = e.INVALID_NODE_TYPE_ERR; throw e; }
        let i;
        for(i = 0; i < p.childNodes.length; ++i)
            if(p.childNodes[i] == n) break;
        if(i < p.childNodes.length) this.setStart(p, i), this.setEnd(p, i + 1);
    }

    get startContainer() { return this.start0; }
    get endContainer() { return this.end0; }
    get startOffset() { return this.start1; }
    get endOffset() { return this.end1; }

    // normalize node and offset to the actual node.
    // So we don't have to repeat this logic in every method that needs it.
    // results are left in this.
    normal$ize()
    {
        // start node end node start offset end offset
        let sn = this.start0, en = this.end0, so = this.start1, eo = this.end1, type;
        if(so) {
            type = sn.nodeType;
            if(type != 3 && type != 4 && type != 8) {
                if(sn.childNodes.length <= so) return false;
                sn = sn.childNodes[so], so = 0;
            }
        }
        if(eo) {
            type = en.nodeType;
            if(type != 3 && type != 4 && type != 8) {
                if(en.childNodes.length < eo) return false;
                if(en.childNodes.length == eo)
                    this.end$mark = en.appendChild(document.createComment(""));
                en = en.childNodes[eo], eo = 0;
            }
        }
        this.sn = sn, this.en = en, this.so = so, this.eo = eo;
        return true;
    }

    unnormal$ize()
    {
        delete this.sn; delete this.en;
        delete this.so; delete this.eo;
        if(this.end$mark) { this.end$mark.remove(); delete this.end$mark; }
    }

/* there are two different designs, with pros and cons.
We could call getElementsByTagName('*') once, and the resulting live array
would always be available for future calls to this range object.
Or - we could call gebtn() as needed.
The former is better if the program is calling Range instance methods
over and over again throughout the life of the web page.
The latter is better if a few calls set up the range, and then it is not
modified or queried very often thereafter.
One website may run one way, another may run the other way.
There is no clear correct answer.
I'll probably do the simplest thing, which is to call gebtn as needed. */

    toString()
    {
        if(!this.normal$ize()) return "";
        const anc = this.anc;
        if(!anc) return ""; // should never happen
        if(this.sn == this.en) {
            if(this.eo <= this.so) { this.unnormal$ize(); return ""; }
            const t = this.sn;
            let u = "";
            if(t.nodeType == 3) u = t.data.substring(this.so, this.eo);
            this.unnormal$ize();
            return u;
        }
        const list = gebtn(anc, '*', true, true);
        let j = -1, k = list.length;
        if(this.sn != anc) {
            j = list.indexOf(this.sn);
            if(j < 0) { this.unnormal$ize(); return ""; }
        }
        if(this.en != anc) {
            k = list.indexOf(this.en);
            if(k < 0) { this.unnormal$ize(); return ""; }
        }
        if(k <= j) { this.unnormal$ize(); return ""; }
        let s = "";
        if(anc == this.sn) {
            if(anc.nodeType == 3) s += anc.data.substr(this.so)
            ++j;
        }
        for(; j < k; ++j) {
            const t = list[j];
        const b = (t == this.sn ? this.so : 0);
            if(t.nodeType == 3) s += t.data.substr(b);
            if(t.nodeType == 1 && t.nodeName == "SCRIPT") s += t.text.substr(b);
        }
        if(j < list.length && this.eo) {
            const t = list[j];
            if(t.nodeType == 3) s += t.data.substr(0, this.eo)
        }
        this.unnormal$ize();
        return s;
    }

    // this is very similar to toString
    get collapsed() {
        if(!this.normal$ize()) return true;
        const anc = this.anc;
        if(!anc) return true;
        if(this.sn == this.en) {
            if(this.eo <= this.so) { this.unnormal$ize(); return true; }
            const t = this.sn;
            this.unnormal$ize();
            return t.nodeType != 3 && t.nodeType != 8;
        }
        const list = gebtn(anc, '*', true, true);
        let j = -1, k = list.length;
        if(this.sn != anc) {
            j = list.indexOf(this.sn);
            if(j < 0) { this.unnormal$ize(); return true; }
        }
        if(this.en != anc) {
            k = list.indexOf(this.en);
            if(k < 0) { this.unnormal$ize(); return true; }
        }
        this.unnormal$ize();
        return k <= j;
    }

collapse(side) {
        if(typeof side == "boolean" && side)
            this.end0 = this.start0, this.end1 = this.start1;
        else this.start0 = this.end0, this.start1 = this.end1;
        this.setanc(this.start0);
    }

    cloneRange() {
        const r = new Range;
        r.start0 = this.start0, r.end0 = this.end0;
        r.start1 = this.start1, r.end1 = this.end1;
        r.setanc(this.anc);
        return r;
    }

    // parse html into a fragment, as though it were written at this spot
    createContextualFragment(h) {
        const div = document.createElement("div");
        div.innerHTML = h;
        const frag = document.createDocumentFragment();
        while(div.firstChild) frag.appendChild(div.firstChild);
        return frag;
    }

    cloneContents() {
        if(!this.normal$ize()) return document.createDocumentFragment();
        this.base = this.anc ? this.anc : this.start0;
        const newnode = mw$.cloneNodeHelper(this.base, true, 2, this);
        delete this.base;
        this.unnormal$ize();
        return newnode;
    }

    extractContents() {
        if(!this.normal$ize()) return document.createDocumentFragment();
        this.indelete = true;
        const anc = this.anc;
// prepare for the range that results from deleteContents or extractContents
        let s1 = this.start1;
        if(anc != this.start0) {
            let y = this.start0;
            while(y && y.parentNode != this.anc) y = y.parentNode;
            if(y) {
                const l = anc.childNodes.length;
                for(s1 = 0; s1 < l; ++s1)
                    if(anc.childNodes[s1] == y) break;
                if(s1 < l) ++ s1;
            }
        }
        const newnode = mw$.cloneNodeHelper(this.anc, true, 5, this);
        delete this.indelete;
        this.unnormal$ize();
        this.start0 = anc, this.start1 = s1;
        this.end0 = anc, this.end1 = s1;
        return newnode;
    }

    // compare nodes and offsets
    static orderNodes(n1, n2, o1, o2) {
        if(n1 == n2)
            return o1 < o2 ? -1 : o1 > o2 ? 1 : 0;
        const v = n1.compareDocumentPosition(n2);
        if(v == n1.DOCUMENT_POSITION_DISCONNECTED) {
            // oops - not even in the same tree
            // there is no right answer here
            return null;
        }
        return v&n1.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    }

    compareBoundaryPoints(how, other) {
        if(!this.normal$ize()) return null;
        if(!other.normal$ize()) { this.unnormal$ize(); return null; }
        let v = null;
        if(how == this.START_TO_START)
            v = Range.orderNodes(this.sn, other.sn, this.so, other.so);
        if(how == this.START_TO_END)
            v = Range.orderNodes(this.en, other.sn, this.eo, other.so);
        if(how == this.END_TO_END)
            v = Range.orderNodes(this.en, other.en, this.eo, other.eo);
        if(how == this.END_TO_START)
            v = Range.orderNodes(this.sn, other.en, this.so, other.eo);
        this.unnormal$ize();
        other.unnormal$ize();
        return v;
    }

    deleteContents() {
        if(!this.normal$ize()) return;
        const n1 = this.sn, n2 = this.en;
        const o1 = this.so, o2 = this.eo;
        if(n1 == n2) {
            if((n1.nodeType != 3 && n1.nodeType != 8) ||
            (o2 <= o1)) {
                this.unnormal$ize();
                return;
            }
            n1.data = n1.data.substr(0, o1) + n1.data.substr(o2);
            this.end1 = o1;
            this.unnormal$ize();
            return;
        }
        const result = {};
                Node.commonAncestor(n1, n2, result);
                const anc = result.root; // should be the same as this.anc
        if(!anc) { this.unnormal$ize(); return; }
        this.indelete = true;
        const i = result.i, j = result.j;
        const py = result.py, pz = result.pz;
        let y, z, t, k;
        if(i && j) {
            y = py[i-1], z =pz[j-1];
            for(t = y.nextSibling; t; t = t.nextSibling)
                if(t == z) break;
            if(!t) { // start and end out of order
                this.unnormal$ize();
                delete this.indelete;
                return;
            }
            // delete everything between y and z
            for(t = y.nextSibling; t && t != z; t = y.nextSibling)
                t.remove();
        }
        for(k = 0; k < i - 1; ++k)
            for(t = py[k].nextSibling; t; t = py[k].nextSibling)
                t.remove();
        for(k = 0; k < j - 1; ++k)
            for(t = pz[k].previousSibling; t; t = pz[k].previousSibling)
                t.remove();
// I'm not going to remove head or body, so make sure anc is not document
        if(i && !j && anc != document) {
            y = py[i-1];
            for(t = y.nextSibling; t; t = y.nextSibling)
                t.remove();
        }
        if(!i && j && anc != document) {
            z = pz[j-1];
            for(t = z.previousSibling; t; t = z.previousSibling)
                t.remove();
        }
        if(i && (n1.nodeType == 3 || n1.nodeType == 8) && o1 > 0)
            n1.data = n1.data.substr(0, o1);
// delete the start node if it is there by offset
        if(n1 != this.start0) n1.remove();
        if(j) {
            if((n2.nodeType == 3 || n2.nodeType == 8) && o2 > 0)
                n2.data = n2.data.substr(o2), this.start1 = this.end1 = 0;
        }
        this.unnormal$ize();
        delete this.indelete;
// deleteContents produces a special, collapsed range
        if(i) {
            this.start0 = anc;
            y = py[i-1];
            const l = anc.childNodes.length;
            for(this.start1 = 0; this.start1 < l; ++this.start1)
                if(anc.childNodes[this.start1] == y) break;
            if(this.start1 < l) ++ this.start1;
        }
        this.end0 = anc, this.end1 = this.start1;
    }

// This function is limited in what it can do, in the type of range
// that it will accept. Chrome is also limited but it may allow
// for more possibilities.
    surroundContents(a)
    {
        if(!a || a.nodeType != 1) { alert3("surround invalid node"); return; }
        if(this.start0 != this.end0) {
            const e = new Error("surrounding partial or nonadjacent nodes");
            throw e;
        }
        const y = this.start0, o1 = this.start1, o2 = this.end1;
        if(y.nodeType == 3) {
            const p = y.parentNode;
            if(!p) { const e = new Error("missing parent"); e.code = e.INVALID_NODE_TYPE_ERR; throw e; }
            p.insertBefore(a, y);
            p.insertBefore(document.createTextNode(y.data.substring(0, o1)), a);
            a.textContent = y.data.substring(o1, o2);
            y.data = y.data.substring(o2);
            // reposition the range at the new node that surrounds
            this.selectNode(a);
            return;
        }
        if(o1 == o2) { alert3("surround empty range"); return; }
        if(o2 > y.childNodes.length) { alert3("surround offset out of bounds"); return; }
        for(let k = o1; k < o2; ++k)
            a.appendChild(y.childNodes[o1]);
        if(o1 == y.childNodes.length) y.appendChild(a);
        else y.insertBefore(a, y.childNodes[o1]);
        this.selectNode(a);
    }

    insertNode(n)
    {
        const y = this.start0,  p = y.parentNode,  type = y.nodeType;
        const o = this.start1;
        if(type == 4 || type == 8 || type == 10) {
            alert3("insertNode into comment or data section");
            return;
        }
        if(type == 3) { // text
            if(!p) { const e = new Error("missing parent"); e.code = e.INVALID_NODE_TYPE_ERR; throw e; }
            const v = y.data;
            if(v.length <= o) { y.after(n); return; }
            const t = document.createTextNode(v.substr(o));
            y.after(t);
            y.data = v.substr(0, o);
            y.after(n);
            this.start1 = o;
            if(this.end0 == y) this.end0 = t, this.end1 = 0, this.setanc(p);
            return;
        }
        if(o) y.insertBefore(n, y.childNodes[o]);
        else y.prepend$child(n);
        if(y == this.end0) this.end1++;
    }

    selectNodeContents(n)
    {
        if(!n) return;
        this.start0 = this.end0 = n;
        this.start1 = 0;
        const type = n.nodeType;
        if(type == 3 || type == 4 || type == 8)
            this.end1 = n.data.length;
        else this.end1 = n.childNodes.length;
        this.setanc(n);
    }

}
swc(Range);

Range.registry = new FinalizationRegistry(t => {
    const s1 = t.range$set;
    if(!s1) return;
    const s2 = new Set(s1);
    s2.forEach(k => {
        if(!k.deref()) {
            s1.delete(k);
            if(db$flags(6))
                alert3(`range with ancestor ${t.nodeName} ${t.eb$seqno} is freed`);
        }
    });
    if(!s1.size) delete t.range$set;
});

/* Turn the name of a module, as written in an import, into its url.
base is the url of the module that is doing the import.
This is called from C, eb_module_normalize() in jseng-quick.c.
The import map, if there is one, is in <script type=importmap>, as json. */
;(function() {
const isurl = (n) => /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(n);
const isrel = (n) => /^(\/|\.\/|\.\.\/)/.test(n);
let map = null, mapcount = -1;
function importMap()
{
    const scripts = [];
    for(const t of document.getElementsByTagName("script"))
        if(typeof t.type == "string" && t.type.toLowerCase() == "importmap")
            scripts.push(t);
    if(map && scripts.length == mapcount) return map;
    map = {imports: {}, scopes: {}};
    mapcount = scripts.length;
    const docbase = window.eb$base;
    const key = (k) => (isurl(k) || isrel(k)) ? resolveURL(docbase, k) : k;
    const table = (from, to) => {
        if(!from || typeof from != "object") return;
        for(const k in from) {
            const k2 = key(k);
            // the first map to mention a name wins
            if(k2 in to || typeof from[k] != "string") continue;
            to[k2] = resolveURL(docbase, from[k]);
        }
    };
    for(const t of scripts) {
        let j;
        try { j = JSON.parse(t.text); } catch(e) {
            alert3("import map is not json: " + e);
            continue;
        }
        if(!j || typeof j != "object") continue;
        table(j.imports, map.imports);
        if(j.scopes && typeof j.scopes == "object")
            for(const sc in j.scopes) {
                const sc2 = resolveURL(docbase, sc);
                if(!map.scopes[sc2]) map.scopes[sc2] = {};
                table(j.scopes[sc], map.scopes[sc2]);
            }
    }
    return map;
}
// an exact match, or the longest prefix that ends in slash
function lookup(table, name)
{
    if(typeof table[name] == "string") return table[name];
    let best = null;
    for(const k in table)
        if(k.endsWith("/") && name.startsWith(k) &&
        (!best || k.length > best.length)) best = k;
    return best ? table[best] + name.substring(best.length) : null;
}
swp("eb$resolveModule", function(base, name) {
    // import() in an ordinary script, which is known by its file name only
    if(!isurl(base) && isurl(window.eb$base)) base = window.eb$base;
    const m = importMap();
    const url = isurl(name) ? name : isrel(name) ? resolveURL(base, name) : null;
    const want = url ?? name;
    // the most specific scope that holds the importer comes first
    const scopes = Object.keys(m.scopes).sort((a, b) => b.length - a.length);
    for(const sc of scopes) {
        if(base != sc && !(sc.endsWith("/") && base.startsWith(sc))) continue;
        const r = lookup(m.scopes[sc], want);
        if(r) return r;
    }
    return lookup(m.imports, want) ?? want;
});
})();

swp("onmessage$$queue", []);
swpv("postMessage", function (message,target_origin, transfer) {
    // A script may call this with no arguments, to see that it throws.
    if(!arguments.length)
        throw new TypeError("postMessage requires at least 1 argument");
    // The second argument can be an object: {targetOrigin, transfer}
    if(target_origin && typeof target_origin == "object") {
        transfer = target_origin.transfer;
        target_origin = target_origin.targetOrigin;
    }
    if(target_origin != null) target_origin = String(target_origin);
    let locstring = `${window.location.protocol}//${window.location.hostname}:${window.location.port}`;
    if(!window.location.port)
        locstring += window.mw$.setDefaultPort(window.location.protocol);
    const my_win = my$win();
    if (!target_origin || target_origin == '/') {
        let l = my_win.location;
        target_origin = l.protocol + "//" + l.hostname;
    }

    if(target_origin != '*' && !target_origin.match(/:\d*$/)) {
        // We need a port but don't have one
        let target_protocol = target_origin.replace(/:.*/, ":");
        let standard_port = window.mw$.setDefaultPort(target_protocol);
        target_origin += ":" + standard_port;
    }
    // message could be undefined or null, that is allowed
    const mlen = typeof message == "string" ? message.length : 0;
    if (target_origin == locstring || target_origin == "*") {
        const me = {};
        let w = my$win();
        // A blank frame has the origin of its parent, and the script that
        // runs with one of its objects, an xhr perhaps, came from there.
        while((!w.location.protocol || w.location.protocol == "about:") &&
        w.parent && w.parent !== w)
            w = w.parent;
        let l = w.location;
        me.origin = l.protocol + "//" + l.hostname;
        me.data = window.structuredClone(message);
        me.source = w;
        if(transfer) {
            me.ports = transfer;
            // If these objects had a context, they are now owned by this one.
            for(let i = 0; i < transfer.length; ++i)
                if(transfer[i].eb$ctx) transfer[i].eb$ctx = window.eb$ctx;
        }
        window.onmessage$$queue.push(me);
        alert3("posting message of length " + mlen + " to window context " + window.eb$ctx + " ↑" +
            (mlen >= 200 ? "long" : message)
            + "↑");
    } else {
        alert3("postMessage mismatch " + locstring + " | " + target_origin + " carrying ↑" +
            (mlen >= 200 ? "long" : message)
            + "↑");
    }
})
swp("onmessage$$running", mw$.onmessage$$running)

swp("MediaQueryList", function() {
    this.matches = false;
    this.media = "";
});
swpp("MediaQueryList", null)
MediaQueryList.prototype.addEventListener = mw$.addEventListener;
MediaQueryList.prototype.removeEventListener = mw$.removeEventListener;
MediaQueryList.prototype.nodeName = "MediaQueryList";
MediaQueryList.prototype.addListener = function(f) { this.addEventListener("mediaChange", f, false); };
MediaQueryList.prototype.removeListener = function(f) { this.removeEventListener("mediaChange", f, false); };

// Pages wrap matchMedia, so it has to be changeable, as it is in a browser.
odp(window, "matchMedia", {value: function(s) {
var q = new MediaQueryList;
q.media = s;
q.matches = eb$media(s);
return q;
}, enumerable:true, writable:true, configurable:true});


sdp("implementation", {
owner: document,
/*********************************************************************
This is my tentative implementation of hasFeature:
hasFeature: function(mod, v) {
// I'll say edbrowse supports html5
var supported = { "html": "5", "Core": "?", "XML": "?"};
if(!supported[mod]) return false;
if(v == undefined) return true; // no version specified
return (v <= supported[mod]);
},
But this page says we're moving to a world where this function is always true,
https://developer.mozilla.org/en-US/docs/Web/API/Document/implementation
so I don't know what the point is.
*********************************************************************/
hasFeature: eb$truefunction,
createDocumentType: function(tag, pubid, sysid) {
if(!tag.match(/^\w+:\w+$/) &&
!tag.match(/^https?:\/\//)) {
// acid 25 says we throw an exception
let e = new Error;
e.code = e.NAMESPACE_ERR;
e.INVALID_ACCESS_ERR = 15;
throw(e);
}
let d = new DocumentType;
// need to set the properties of d based on the parameters of this function
return d;
},
// https://developer.mozilla.org/en-US/docs/Web/API/DOMImplementation/createHTMLDocument
createHTMLDocument: function(t) {
if(t == undefined) t = "Empty"; // the title
var f = this.owner.createElement("iframe");
var d = f.contentDocument; // this is the created document
d.title = t;
return d;
},
createDocument: function(uri, str, t) {
// I don't know if this is right at all, but it's quick and easy
var doc = document.createElementNS(uri, "document");
if(str) {
var below = document.createElementNS(uri, str);
doc.appendChild(below);
}
return doc;
}
})


for(let f of ["alert", "showarg", "showarglist"])
    swpc(f, mw$[f]);

// fetch() on top of xhr. The xhr class is a parameter: a worker passes
// its own, which drops the replies that arrive after the worker has ended.
swp("eb$fetch", function(XHR, input, init)
{
    return new Promise(function(resolve, reject)
    {
        const request = new Request(input, init);
        if (request.signal && request.signal.aborted)
            return reject(new DOMException('Aborted', 'AbortError'));

        const xhr = new XHR();

        function abortXhr() { xhr.abort(); }

        function parseHeaders(rawHeaders)
        {
            const headers = new Headers();
            // Replace instances of \r\n and \n followed by at least one space or horizontal tab with a space
            // https://tools.ietf.org/html/rfc7230#section-3.2
            const preProcessedHeaders = rawHeaders.replace(/\r?\n[\t ]+/g, ' ');
            preProcessedHeaders.split('\r').map(
                (h) => h.indexOf('\n') === 0 ? h.substr(1, h.length) : h
            ).forEach((line) => {
                const parts = line.split(':')
                const key = parts.shift().trim();
                if (key) {
                    const value = parts.join(':').trim();
                    headers.append(key, value);
                }
            });
            return headers;
        }

        xhr.addEventListener("load", function()
        {
            const options = {
                statusText: xhr.statusText,
                headers: parseHeaders(xhr.getAllResponseHeaders() || '')
            };
            // This check if specifically for when a user fetches a file locally from
            // the file system Only if the status is out of a normal range
            if (
                request.url.indexOf('file://') === 0 &&
                (xhr.status < 200 || xhr.status > 599)
            )
                options.status = 200;
            else
                options.status = xhr.status;
            options.url = (
                'responseURL' in xhr
                ? xhr.responseURL
                : options.headers.get('X-Request-URL')
            );
            const body = 'response' in xhr ? xhr.response : xhr.responseText;
            resolve(new Response(body, options));
        });

        xhr.addEventListener("error", function()
        {
            reject(new TypeError('Network request failed'));
        });

        xhr.addEventListener("timeout", function()
        {
            reject(new TypeError('Network request timed out'));
        });

        xhr.addEventListener("abort", function()
        {
            reject(new DOMException('Aborted', 'AbortError'));
        });
        xhr.open(request.method, request.url, true);

        if (request.credentials === 'include') xhr.withCredentials = true;
        else if (request.credentials === 'omit') xhr.withCredentials = false;

        if ('responseType' in xhr) xhr.responseType = 'blob';
        let h;
        if (
            init &&
            typeof init == "object" &&
            init.headers &&
            !(init.headers instanceof Headers)
        ) {
            h = new Headers;
            for (const [name, value] of Object.entries(init.headers))
                h.append(name, value);
            for (const [name, value] of request.headers)
                if (!h.has(name)) h.set(name, value);
        }
        else
            h = request.headers;

        for (const [name, value] of h) xhr.setRequestHeader(name, value);

        if (request.signal) {
            request.signal.addEventListener('abort', abortXhr);
            xhr.addEventListener("readystatechange", function()
            {
                // DONE (success or failure)
                if (xhr.readyState === 4)
                    request.signal.removeEventListener('abort', abortXhr);
            });
        }

        xhr.send(request[Symbol.for("FetchHelper.make$options")]().body);
    });
});
this.fetch = function(input, init)
{
    return eb$fetch(XMLHttpRequest, input, init);
}
sfts(fetch);
odp(this, "fetch", {enumerable: false, writable: true, configurable: true});

// pages seem to want document.style to exist
sdp("style", new CSSStyleDeclaration)
document.style.element = document;
document.style.bgcolor = "white";

// originally ms extension pre-DOM, we don't fully support it
//but offer the legacy document.all.tags method.
sdp("all", {})
document.all.tags = function(s) {
return mw$.gebtn(document.body, s.toLowerCase(), false, true);
}

/*********************************************************************
We may want to capture the mod time from the http headers, when we download,
and remember it and use it here. It would be more efficient,
and obviate the case where the head request didn't work for some reason.
But retain only the base html modification time, not js files, css files,
frames on the page, etc.
And update if the page is replaced with another page.
So we have to be a bit careful.
There is also the matter of a local html file. It would be good to grab
the modification time on the file, stat().
That requires a native method, that we could put in the master window;
is there any security risk in doing that?
Meantime, this should serve.
We may want to put it on Document.prototype, not just the primary document,
I don't know if that makes sense.
*********************************************************************/
odp(document, "lastModified", {
get: function() {
return mw$.lastModifiedByHead(this.location);
}});

swp("eb$demin", mw$.deminimize)
swp("eb$watch", mw$.addTrace)
/*
swp("$uv", [])
swp("$uv$sn", 0)
*/
swpc("$jt$c", 'z')
swpc("$jt$sn", 0)

// Local storage, this is per window.
// Then there's sessionStorage, and honestly I don't understand the difference.
swp("localStorage", {})
swp("sessionStorage", {})
; (function() {
var cnlist = [localStorage, sessionStorage];
for(let cn of cnlist) {
odp( cn, "attributes", { get: function(){ if(!this.attributes$2) {
Object.defineProperty(this, "attributes$2", {value:new NamedNodeMap})
this.attributes$2.owner = this
this.attributes$2.ownerDocument = document
}
return this.attributes$2}})
// tell me we don't have to do NS versions of all these.
cn.getAttribute = cn.getItem = Element.prototype.getAttribute;
cn.setAttribute = cn.setItem = Element.prototype.setAttribute;
cn.removeAttribute = cn.removeItem = Element.prototype.removeAttribute;
cn.clear = function() {
var l;
while(l = this.attributes.length)
this.removeItem(this.attributes[l-1].name);
}
}
})()

// On the first call this setter just creates the url, the location of the
// current web page, But on the next call it has the side effect of replacing
// the web page with the new url.
odp(window, "location", {
    get: function() { return window.location$2; },
    set: function(h) {
        if(!window.location$2) {
            window.location$2 = new z$URL(h);
        } else {
            window.location$2.href = h;
        }
    }, enumerable:true});
// We need location$2 so we can define origin and replace etc
swpc("location$2", new URL)
odp(location$2, "origin", {get:function(){
return this.protocol ? this.protocol + "//" + this.host : null}});
odp(window, "origin", {get: function(){return location.origin}});
sdp("location$2", new URL)
odp(document, "location", {
get: function() { return this.location$2; },
set: function(h) {
if(!this.location$2) {
this.location$2 = new z$URL(h);
} else {
this.location$2.href = h;
}
}, enumerable:true});
    location.replace = document.location.replace = function(s) { this.href = s};
odp(window.location,'replace',{enumerable:false});
odp(document.location,'replace',{enumerable:false});
    location.reload = document.location.reload = function() { this.href = location + ''};
odp(window.location,'reload',{enumerable:false});
odp(document.location,'reload',{enumerable:false});
odp(window.location,'eb$ctx',{value:eb$ctx});
odp(document.location,'eb$ctx',{value:eb$ctx});

// nasa.gov and perhaps other sites check for self.constructor == Window.
// That is, Window should be the constructor of window.
// The constructor is Object by default.
swp("constructor", Window)

swp("eb$qs$start", function() {
    // html parsed, rebuild the HTMLCollections under document
    markAllCollections();
    // now gather the css rules for inject before after
    mw$.cssGather(window);
    mw$.frames$rebuild(window);
})
swp("cssGather0", function() {
    mw$.cssGather(window);
})
swp("makeSheets0", function(all) {
    mw$.makeSheets(window, all);
})
swp("frames$rebuild", function() {mw$.frames$rebuild(window);})

swp("DOMParser", mw$.DOMParser)

swp("XMLSerializer", function(){})
XMLSerializer.prototype.serializeToString = function(root) {
alert3("trying to use XMLSerializer");
return "<div>XMLSerializer not yet implemented</div>"; }

sdp("xmlVersion", 0)

class MutationObserver
{
    observed$window = my$win();
    active = false;
    targets = new Eb$IterableWeakMap;
    notification$queue = [];

    constructor(f)
    {
        if (typeof f !== "function") throw new TypeError("not a function");
        this.callback = f;
    }

    disconnect()
    {
        const ts = this.targets.size;
        const nl = this.notification$queue.length;
        alert3(`MutationObserver disconnecting from ${ts} targets with ${nl} unprocessed records`);
        this.notification$queue.length =  0;
        this.active = false;
        for (const t of this.targets.keys()) {
            alert4(`MutationObserver disconnecting ${t.dom$class} tag ${t.eb$seqno}`);
            // Clear the strong reference in case the observer is being dropped
            t.eb$observers.delete(this);
            // Clear the weak reference in case the observer is being reused
            this.targets.delete(t);
        }
    }

    observe(target, cfg)
    {
        /* Not sure if this ever happens in the wild but protect against someone
            accidentally externally altering the config for an observed target as
            the config is passed in by reference.
        */
        const cfg_copy = structuredClone(cfg);
        if (!this.observe$target(target, cfg_copy)) return; // unobservable
        if (cfg_copy.subtree)
            this.observe$subtree(target, cfg_copy);
    }

    observe$target(target, cfg, dbg=alert3)
    {
        const dbp = db$flags(6) ? dbg : eb$voidfunction;
        // May have other valid targets so don't disconnect
        if (typeof cfg != "object" || !(target instanceof Node))
            throw new TypeError("invalid argument types");
        // Are there other unobservable elements?
        if (target.nodeName && target.nodeName == "TEMPLATE") {
            dbp(`not observing ${target.dom$class} tag ${target.eb$seqno} config ${JSON.stringify(cfg)}`)
            return false;
        }
        dbp(`observing ${target.dom$class} tag ${target.eb$seqno} config ${JSON.stringify(cfg)}`)
        this.targets.set(target, cfg);
        this.active = true;
        if (!target.eb$observers) {
            dbp("Attaching first observer");
            Object.defineProperty(target, "eb$observers", {value: new Set});
        }
        target.eb$observers.add(this);
        return true;
    }

    observe$subtree(target, cfg)
    {
        /* If we're observing subtrees then we need to directly observe those
            targets as well as the idea is that if a subtree is moved we keep
            observing that. We will fix appended children in mutFixup. This also
            means that, if the surrounding scripting doesn't care about this
            observer (i.e. doesn't hold any other strong references) and all its
            targets go away then it'll be cleaned up also. This is per spec, avoids
            a memory leak and makes the mutFixup code much simpler when it comes
            to handling advanced observer use-cases.
        */
        if (target.is$frame) return;
        let a = Array.from(target.childNodes);
        let i = 0;
        let n;
        while (i < a.length) {
            n = a[i++];
            if (!this.targets.has(n))
                if (!this.observe$target(n, cfg, alert4)) continue;
            if (n.is$frame) continue;
            if (n.childNodes) a.push(...n.childNodes);
        }
    }

    takeRecords()
    {
        // Shallow clone as the records must refer to the DOM and are otherwise safe
        const ret = this.notification$queue.slice();
        /* Drop our copy of the records as we've processed them now and don't want
            to be impacted by external changes. */
        this.notification$queue.length = 0;
        return ret;
    }
}
swc(MutationObserver);

class MutationRecord
{
    oldValue = null;
    nextSibling = null;
    previousSibling = null;
}
swc(MutationRecord);

swpv("crypto", {})
// The bytes come from openssl, by way of eb$random; not from Math.random().
crypto.getRandomValues = function(a) {
const ok = [Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array,
Int32Array, Uint32Array, BigInt64Array, BigUint64Array];
if(!ArrayBuffer.isView(a))
throw new TypeError("getRandomValues needs a typed array");
if(!ok.some(c => a instanceof c))
throw new DOMException("getRandomValues needs an integer typed array", "TypeMismatchError");
if(a.byteLength > 65536)
throw new DOMException("getRandomValues: more than 65536 bytes", "QuotaExceededError");
if(!eb$random(a))
throw new DOMException("no random bytes available", "OperationError");
return a;
}

// a version 4 uuid, from the same random numbers as getRandomValues
crypto.randomUUID = function() {
const b = crypto.getRandomValues(new Uint8Array(16));
b[6] = b[6] & 0x0f | 0x40, b[8] = b[8] & 0x3f | 0x80;
const h = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
}

swpc("ra$step", 0)
swpvc("requestAnimationFrame", function(f) {
// There is nothing to animate, but scripts wait for the callback.
if(typeof f == "function") setTimeout(() => f(performance.now()), 50);
return ++ra$step;
})

swpvc("cancelAnimationFrame", eb$voidfunction)

// We are idle once the current script is done, so this is a short timer.
swpvc("requestIdleCallback", function(f) {
return setTimeout(() => f({didTimeout: false, timeRemaining: () => 50}), 1);
})
swpvc("cancelIdleCallback", function(id) { clearTimeout(id); })

// A script hands us an error that it caught, as though it were not caught.
// It goes to the error handlers of the window, and to the log if none
// of them calls preventDefault().
odp(window, "reportError", {enumerable:true, writable:true, configurable:true, value: function(e) {
if(!arguments.length) throw new TypeError("reportError requires an argument");
let message = "Uncaught " + e, filename = "", lineno = 0, colno = 0;
if(e && typeof e.stack == "string") {
const m = e.stack.match(/\((.*):(\d+):(\d+)\)/);
if(m) filename = m[1], lineno = +m[2], colno = +m[3];
}
const ev = new ErrorEvent("error", {message, filename, lineno, colno, error: e, cancelable: true});
if(window.dispatchEvent(ev)) alert3(message + (e && e.stack ? "\n" + e.stack : ""));
}});

/*********************************************************************
Third party code: TextEncoder, TextDecoder, Blob, File, FileReader,
URL.createObjectURL, URLSearchParams and FormData.
This was in shared.js, one copy for all windows, and that made trouble.
The arrays that it returned were arrays of the master window,
so that instanceof Uint8Array was false in the page;
FileReader could not find the document;
and the classes were frozen, though some libraries add to them.
Here each window compiles its own copy.
If you want to grab a more recent snapshot, and you're not sure
what I had to change to make it work, look for the edbrowse: comments.
*********************************************************************/

// TextDecoder TextEncoder   https://github.com/anonyco/FastestSmallestTextEncoderDecoder
// There is a minimized version, which I don't use here.

{ // a block, so that this flag is not a property of the window
/** @define {boolean} */
const ENCODEINTO_BUILD = false;

(function(window){
	"use strict";
	//var log = Math.log;
	//var LN2 = Math.LN2;
	//var clz32 = Math.clz32 || function(x) {return 31 - log(x >> 0) / LN2 | 0};
	var fromCharCode = String.fromCharCode;
	var Object_prototype_toString = ({}).toString;
	var sharedArrayBufferString = Object_prototype_toString.call(window["SharedArrayBuffer"]);
	var undefinedObjectString = Object_prototype_toString();
	var NativeUint8Array = window.Uint8Array;
	var patchedU8Array = NativeUint8Array || Array;
	var nativeArrayBuffer = NativeUint8Array ? ArrayBuffer : patchedU8Array;
	var arrayBuffer_isView = nativeArrayBuffer.isView || function(x) {return x && "length" in x};
	var arrayBufferString = Object_prototype_toString.call(nativeArrayBuffer.prototype);
	var window_encodeURIComponent = encodeURIComponent;
	var window_parseInt = parseInt;
	var TextEncoderPrototype = TextEncoder["prototype"];
	var GlobalTextEncoder = window["TextEncoder"];
	var decoderRegexp = /[\xc0-\xff][\x80-\xbf]+|[\x80-\xff]/g;
	var encoderRegexp = /[\x80-\uD7ff\uDC00-\uFFFF]|[\uD800-\uDBFF][\uDC00-\uDFFF]?/g;
	var tmpBufferU16 = new (NativeUint8Array ? Uint16Array : patchedU8Array)(32);
	var globalTextEncoderPrototype;
	var globalTextEncoderInstance;
	
	/*function decoderReplacer(encoded) {
		var cp0 = encoded.charCodeAt(0), codePoint=0x110000, i=0, stringLen=encoded.length|0, result="";
		switch(cp0 >> 4) {
			// no 1 byte sequences
			case 12:
			case 13:
				codePoint = ((cp0 & 0x1F) << 6) | (encoded.charCodeAt(1) & 0x3F);
				i = codePoint < 0x80 ? 0 : 2;
				break;
			case 14:
				codePoint = ((cp0 & 0x0F) << 12) | ((encoded.charCodeAt(1) & 0x3F) << 6) | (encoded.charCodeAt(2) & 0x3F);
				i = codePoint < 0x800 ? 0 : 3;
				break;
			case 15:
				if ((cp0 >> 3) === 30) {
					codePoint = ((cp0 & 0x07) << 18) | ((encoded.charCodeAt(1) & 0x3F) << 12) | ((encoded.charCodeAt(2) & 0x3F) << 6) | (encoded.charCodeAt(3) & 0x3F);
					i = codePoint < 0x10000 ? 0 : 4;
				}
		}
		if (i) {
		    if (stringLen < i) {
		    	i = 0;
		    } else if (codePoint < 0x10000) { // BMP code point
				result = fromCharCode(codePoint);
			} else if (codePoint < 0x110000) {
				codePoint = codePoint - 0x10080|0;//- 0x10000|0;
				result = fromCharCode(
					(codePoint >> 10) + 0xD800|0,  // highSurrogate
					(codePoint & 0x3ff) + 0xDC00|0 // lowSurrogate
				);
			} else i = 0; // to fill it in with INVALIDs
		}
		
		for (; i < stringLen; i=i+1|0) result += "\ufffd"; // fill rest with replacement character
		
		return result;
	}*/
	function TextDecoder(){};
	TextDecoder["prototype"]["decode"] = function(inputArrayOrBuffer){
		var inputAs8 = inputArrayOrBuffer, asObjectString;
		if (!arrayBuffer_isView(inputAs8)) {
			asObjectString = Object_prototype_toString.call(inputAs8);
			if (asObjectString !== arrayBufferString && asObjectString !== sharedArrayBufferString && asObjectString !== undefinedObjectString)
				throw TypeError("Failed to execute 'decode' on 'TextDecoder': The provided value is not of type '(ArrayBuffer or ArrayBufferView)'");
			inputAs8 = NativeUint8Array ? new patchedU8Array(inputAs8) : inputAs8 || [];
		}
		
		var resultingString="", tmpStr="", index=0, len=inputAs8.length|0, lenMinus32=len-32|0, nextEnd=0, nextStop=0, cp0=0, codePoint=0, minBits=0, cp1=0, pos=0, tmp=-1;
		// Note that tmp represents the 2nd half of a surrogate pair incase a surrogate gets divided between blocks
		for (; index < len; ) {
			nextEnd = index <= lenMinus32 ? 32 : len - index|0;
			for (; pos < nextEnd; index=index+1|0, pos=pos+1|0) {
				cp0 = inputAs8[index] & 0xff;
				switch(cp0 >> 4) {
					case 15:
						cp1 = inputAs8[index=index+1|0] & 0xff;
						if ((cp1 >> 6) !== 0b10 || 0b11110111 < cp0) {
							index = index - 1|0;
							break;
						}
						codePoint = ((cp0 & 0b111) << 6) | (cp1 & 0b00111111);
						minBits = 5; // 20 ensures it never passes -> all invalid replacements
						cp0 = 0x100; //  keep track of th bit size
					case 14:
						cp1 = inputAs8[index=index+1|0] & 0xff;
						codePoint <<= 6;
						codePoint |= ((cp0 & 0b1111) << 6) | (cp1 & 0b00111111);
						minBits = (cp1 >> 6) === 0b10 ? minBits + 4|0 : 24; // 24 ensures it never passes -> all invalid replacements
						cp0 = (cp0 + 0x100) & 0x300; // keep track of th bit size
					case 13:
					case 12:
						cp1 = inputAs8[index=index+1|0] & 0xff;
						codePoint <<= 6;
						codePoint |= ((cp0 & 0b11111) << 6) | cp1 & 0b00111111;
						minBits = minBits + 7|0;
						
						// Now, process the code point
						if (index < len && (cp1 >> 6) === 0b10 && (codePoint >> minBits) && codePoint < 0x110000) {
							cp0 = codePoint;
							codePoint = codePoint - 0x10000|0;
							if (0 <= codePoint/*0xffff < codePoint*/) { // BMP code point
								//nextEnd = nextEnd - 1|0;
								
								tmp = (codePoint >> 10) + 0xD800|0;   // highSurrogate
								cp0 = (codePoint & 0x3ff) + 0xDC00|0; // lowSurrogate (will be inserted later in the switch-statement)
								
								if (pos < 31) { // notice 31 instead of 32
									tmpBufferU16[pos] = tmp;
									pos = pos + 1|0;
									tmp = -1;
								}  else {// else, we are at the end of the inputAs8 and let tmp0 be filled in later on
									// NOTE that cp1 is being used as a temporary variable for the swapping of tmp with cp0
									cp1 = tmp;
									tmp = cp0;
									cp0 = cp1;
								}
							} else nextEnd = nextEnd + 1|0; // because we are advancing i without advancing pos
						} else {
							// invalid code point means replacing the whole thing with null replacement characters
							cp0 >>= 8;
							index = index - cp0 - 1|0; // reset index  back to what it was before
							cp0 = 0xfffd;
						}
						
						
						// Finally, reset the variables for the next go-around
						minBits = 0;
						codePoint = 0;
						nextEnd = index <= lenMinus32 ? 32 : len - index|0;
					/*case 11:
					case 10:
					case 9:
					case 8:
						codePoint ? codePoint = 0 : cp0 = 0xfffd; // fill with invalid replacement character
					case 7:
					case 6:
					case 5:
					case 4:
					case 3:
					case 2:
					case 1:
					case 0:
						tmpBufferU16[pos] = cp0;
						continue;*/
					default:
						tmpBufferU16[pos] = cp0; // fill with invalid replacement character
						continue;
					case 11:
					case 10:
					case 9:
					case 8:
				}
				tmpBufferU16[pos] = 0xfffd; // fill with invalid replacement character
			}
			tmpStr += fromCharCode(
				tmpBufferU16[ 0], tmpBufferU16[ 1], tmpBufferU16[ 2], tmpBufferU16[ 3], tmpBufferU16[ 4], tmpBufferU16[ 5], tmpBufferU16[ 6], tmpBufferU16[ 7],
				tmpBufferU16[ 8], tmpBufferU16[ 9], tmpBufferU16[10], tmpBufferU16[11], tmpBufferU16[12], tmpBufferU16[13], tmpBufferU16[14], tmpBufferU16[15],
				tmpBufferU16[16], tmpBufferU16[17], tmpBufferU16[18], tmpBufferU16[19], tmpBufferU16[20], tmpBufferU16[21], tmpBufferU16[22], tmpBufferU16[23],
				tmpBufferU16[24], tmpBufferU16[25], tmpBufferU16[26], tmpBufferU16[27], tmpBufferU16[28], tmpBufferU16[29], tmpBufferU16[30], tmpBufferU16[31]
			);
			if (pos < 32) tmpStr = tmpStr.slice(0, pos-32|0);//-(32-pos));
			if (index < len) {
				//fromCharCode.apply(0, tmpBufferU16 : NativeUint8Array ?  tmpBufferU16.subarray(0,pos) : tmpBufferU16.slice(0,pos));
				tmpBufferU16[0] = tmp;
				pos = (~tmp) >>> 31;//tmp !== -1 ? 1 : 0;
				tmp = -1;
				
				if (tmpStr.length < resultingString.length) continue;
			} else if (tmp !== -1) {
				tmpStr += fromCharCode(tmp);
			}
			
			resultingString += tmpStr;
			tmpStr = "";
		}

		return resultingString;
	}
	//////////////////////////////////////////////////////////////////////////////////////
	function encoderReplacer(nonAsciiChars){
		// make the UTF string into a binary UTF-8 encoded string
		var point = nonAsciiChars.charCodeAt(0)|0;
		if (0xD800 <= point) {
			if (point <= 0xDBFF) {
				var nextcode = nonAsciiChars.charCodeAt(1)|0; // defaults to 0 when NaN, causing null replacement character
				
				if (0xDC00 <= nextcode && nextcode <= 0xDFFF) {
					//point = ((point - 0xD800)<<10) + nextcode - 0xDC00 + 0x10000|0;
					point = (point<<10) + nextcode - 0x35fdc00|0;
					if (point > 0xffff)
						return fromCharCode(
							(0x1e/*0b11110*/<<3) | (point>>18),
							(0x2/*0b10*/<<6) | ((point>>12)&0x3f/*0b00111111*/),
							(0x2/*0b10*/<<6) | ((point>>6)&0x3f/*0b00111111*/),
							(0x2/*0b10*/<<6) | (point&0x3f/*0b00111111*/)
						);
				} else point = 65533/*0b1111111111111101*/;//return '\xEF\xBF\xBD';//fromCharCode(0xef, 0xbf, 0xbd);
			} else if (point <= 0xDFFF) {
				point = 65533/*0b1111111111111101*/;//return '\xEF\xBF\xBD';//fromCharCode(0xef, 0xbf, 0xbd);
			}
		}
		/*if (point <= 0x007f) return nonAsciiChars;
		else */if (point <= 0x07ff) {
			return fromCharCode((0x6<<5)|(point>>6), (0x2<<6)|(point&0x3f));
		} else return fromCharCode(
			(0xe/*0b1110*/<<4) | (point>>12),
			(0x2/*0b10*/<<6) | ((point>>6)&0x3f/*0b00111111*/),
			(0x2/*0b10*/<<6) | (point&0x3f/*0b00111111*/)
		);
	}
	function TextEncoder(){};
	TextEncoderPrototype["encode"] = function(inputString){
		// 0xc0 => 0b11000000; 0xff => 0b11111111; 0xc0-0xff => 0b11xxxxxx
		// 0x80 => 0b10000000; 0xbf => 0b10111111; 0x80-0xbf => 0b10xxxxxx
		var encodedString = inputString === void 0 ? "" : ("" + inputString), len=encodedString.length|0;
		var result=new patchedU8Array((len << 1) + 8|0), tmpResult;
		var i=0, pos=0, point=0, nextcode=0;
		var upgradededArraySize=!NativeUint8Array; // normal arrays are auto-expanding
		for (i=0; i<len; i=i+1|0, pos=pos+1|0) {
			point = encodedString.charCodeAt(i)|0;
			if (point <= 0x007f) {
				result[pos] = point;
			} else if (point <= 0x07ff) {
				result[pos] = (0x6<<5)|(point>>6);
				result[pos=pos+1|0] = (0x2<<6)|(point&0x3f);
			} else {
				widenCheck: {
					if (0xD800 <= point) {
						if (point <= 0xDBFF) {
							nextcode = encodedString.charCodeAt(i=i+1|0)|0; // defaults to 0 when NaN, causing null replacement character
							
							if (0xDC00 <= nextcode && nextcode <= 0xDFFF) {
								//point = ((point - 0xD800)<<10) + nextcode - 0xDC00 + 0x10000|0;
								point = (point<<10) + nextcode - 0x35fdc00|0;
								if (point > 0xffff) {
									result[pos] = (0x1e/*0b11110*/<<3) | (point>>18);
									result[pos=pos+1|0] = (0x2/*0b10*/<<6) | ((point>>12)&0x3f/*0b00111111*/);
									result[pos=pos+1|0] = (0x2/*0b10*/<<6) | ((point>>6)&0x3f/*0b00111111*/);
									result[pos=pos+1|0] = (0x2/*0b10*/<<6) | (point&0x3f/*0b00111111*/);
									continue;
								}
								break widenCheck;
							}
							point = 65533/*0b1111111111111101*/;//return '\xEF\xBF\xBD';//fromCharCode(0xef, 0xbf, 0xbd);
						} else if (point <= 0xDFFF) {
							point = 65533/*0b1111111111111101*/;//return '\xEF\xBF\xBD';//fromCharCode(0xef, 0xbf, 0xbd);
						}
					}
					if (!upgradededArraySize && (i << 1) < pos && (i << 1) < (pos - 7|0)) {
						upgradededArraySize = true;
						tmpResult = new patchedU8Array(len * 3);
						tmpResult.set( result );
						result = tmpResult;
					}
				}
				result[pos] = (0xe/*0b1110*/<<4) | (point>>12);
				result[pos=pos+1|0] =(0x2/*0b10*/<<6) | ((point>>6)&0x3f/*0b00111111*/);
				result[pos=pos+1|0] =(0x2/*0b10*/<<6) | (point&0x3f/*0b00111111*/);
			}
		}
		return NativeUint8Array ? result.subarray(0, pos) : result.slice(0, pos);
	};
	function polyfill_encodeInto(inputString, u8Arr) {
		var encodedString = inputString === void 0 ?  "" : ("" + inputString).replace(encoderRegexp, encoderReplacer);
		var len=encodedString.length|0, i=0, char=0, read=0, u8ArrLen = u8Arr.length|0, inputLength=inputString.length|0;
		if (u8ArrLen < len) len=u8ArrLen;
		putChars: {
			for (; i<len; i=i+1|0) {
				char = encodedString.charCodeAt(i) |0;
				switch(char >> 4) {
					case 0:
					case 1:
					case 2:
					case 3:
					case 4:
					case 5:
					case 6:
					case 7:
						read = read + 1|0;
						// extension points:
					case 8:
					case 9:
					case 10:
					case 11:
						break;
					case 12:
					case 13:
						if ((i+1|0) < u8ArrLen) {
							read = read + 1|0;
							break;
						}
					case 14:
						if ((i+2|0) < u8ArrLen) {
							//if (!(char === 0xEF && encodedString.substr(i+1|0,2) === "\xBF\xBD"))
							read = read + 1|0;
							break;
						}
					case 15:
						if ((i+3|0) < u8ArrLen) {
							read = read + 1|0;
							break;
						}
					default:
						break putChars;
				}
				//read = read + ((char >> 6) !== 2) |0;
				u8Arr[i] = char;
			}
		}
		return {"written": i, "read": inputLength < read ? inputLength : read};
		// 0xc0 => 0b11000000; 0xff => 0b11111111; 0xc0-0xff => 0b11xxxxxx
		// 0x80 => 0b10000000; 0xbf => 0b10111111; 0x80-0xbf => 0b10xxxxxx
		/*var encodedString = typeof inputString == "string" ? inputString : inputString === void 0 ?  "" : "" + inputString;
		var encodedLen = encodedString.length|0, u8LenLeft=u8Arr.length|0;
		var i=-1, read=-1, code=0, point=0, nextcode=0;
		tryFast: if (2 < encodedLen && encodedLen < (u8LenLeft >> 1)) {
			// Skip the normal checks because we can almost certainly fit the string inside the existing buffer
			while (1) {		// make the UTF string into a binary UTF-8 encoded string
				point = encodedString.charCodeAt(read = read + 1|0)|0;
				
				if (point <= 0x007f) {
					if (point === 0 && encodedLen <= read) {
						read = read - 1|0;
						break; // we have reached the end of the string
					}
					u8Arr[i=i+1|0] = point;
				} else if (point <= 0x07ff) {
					u8Arr[i=i+1|0] = (0x6<<5)|(point>>6);
					u8Arr[i=i+1|0] = (0x2<<6)|(point&0x3f);
				} else {
					if (0xD800 <= point && point <= 0xDBFF) {
						nextcode = encodedString.charCodeAt(read)|0; // defaults to 0 when NaN, causing null replacement character
						
						if (0xDC00 <= nextcode && nextcode <= 0xDFFF) {
							read = read + 1|0;
							//point = ((point - 0xD800)<<10) + nextcode - 0xDC00 + 0x10000|0;
							point = (point<<10) + nextcode - 0x35fdc00|0;
							if (point > 0xffff) {
								u8Arr[i=i+1|0] = (0x1e<<3) | (point>>18);
								u8Arr[i=i+1|0] = (0x2<<6) | ((point>>12)&0x3f);
								u8Arr[i=i+1|0] = (0x2<<6) | ((point>>6)&0x3f);
								u8Arr[i=i+1|0] = (0x2<<6) | (point&0x3f);
								continue;
							}
						} else if (nextcode === 0 && encodedLen <= read) {
							break; // we have reached the end of the string
						} else {
							point = 65533;//0b1111111111111101; // invalid replacement character
						}
					}
					u8Arr[i=i+1|0] = (0xe<<4) | (point>>12);
					u8Arr[i=i+1|0] = (0x2<<6) | ((point>>6)&0x3f);
					u8Arr[i=i+1|0] = (0x2<<6) | (point&0x3f);
					if (u8LenLeft < (i + ((encodedLen - read) << 1)|0)) {
						// These 3x chars are the only way to inflate the size to 3x
						u8LenLeft = u8LenLeft - i|0;
						break tryFast;
					}
				}
			}
			u8LenLeft = 0; // skip the next for-loop 
		}
		
		
		for (; 0 < u8LenLeft; ) {		// make the UTF string into a binary UTF-8 encoded string
			point = encodedString.charCodeAt(read = read + 1|0)|0;
			
			if (point <= 0x007f) {
				if (point === 0 && encodedLen <= read) {
					read = read - 1|0;
					break; // we have reached the end of the string
				}
				u8LenLeft = u8LenLeft - 1|0;
				u8Arr[i=i+1|0] = point;
			} else if (point <= 0x07ff) {
				u8LenLeft = u8LenLeft - 2|0;
				if (0 <= u8LenLeft) {
					u8Arr[i=i+1|0] = (0x6<<5)|(point>>6);
					u8Arr[i=i+1|0] = (0x2<<6)|(point&0x3f);
				}
			} else {
				if (0xD800 <= point && point <= 0xDBFF) {
					nextcode = encodedString.charCodeAt(read = read + 1|0)|0; // defaults to 0 when NaN, causing null replacement character
					
					if (0xDC00 <= nextcode) {
						if (nextcode <= 0xDFFF) {
							read = read + 1|0;
							//point = ((point - 0xD800)<<10) + nextcode - 0xDC00 + 0x10000|0;
							point = (point<<10) + nextcode - 0x35fdc00|0;
							if (point > 0xffff) {
								u8LenLeft = u8LenLeft - 4|0;
								if (0 <= u8LenLeft) {
									u8Arr[i=i+1|0] = (0x1e<<3) | (point>>18);
									u8Arr[i=i+1|0] = (0x2<<6) | ((point>>12)&0x3f);
									u8Arr[i=i+1|0] = (0x2<<6) | ((point>>6)&0x3f);
									u8Arr[i=i+1|0] = (0x2<<6) | (point&0x3f);
								}
								continue;
							}
						} else if (point <= 0xDFFF) {
							point = 65533/*0b1111111111111101*\/;//return '\xEF\xBF\xBD';//fromCharCode(0xef, 0xbf, 0xbd);
						}
					} else if (nextcode === 0 && encodedLen <= read) {
						break; // we have reached the end of the string
					} else {
						point = 65533;//0b1111111111111101; // invalid replacement character
					}
				}
				u8LenLeft = u8LenLeft - 3|0;
				if (0 <= u8LenLeft) {
					u8Arr[i=i+1|0] = (0xe<<<4) | (point>>12);
					u8Arr[i=i+1|0] = (0x2<<6) | ((point>>6)&0x3f);
					u8Arr[i=i+1|0] = (0x2<<6) | (point&0x3f);
				}
			}
		} 
		return {"read": read < 0 ? 0 : u8LenLeft < 0 ? read : read+1|0, "written": i < 0 ? 0 : i+1|0};*/
	};
	if (ENCODEINTO_BUILD) {
		TextEncoderPrototype["encodeInto"] = polyfill_encodeInto;
	}
	
	if (!GlobalTextEncoder) {
		window["TextDecoder"] = TextDecoder;
		window["TextEncoder"] = TextEncoder;
	} else if (ENCODEINTO_BUILD && !(globalTextEncoderPrototype = GlobalTextEncoder["prototype"])["encodeInto"]) {
		globalTextEncoderInstance = new GlobalTextEncoder;
		globalTextEncoderPrototype["encodeInto"] = function(string, u8arr) {
			// Unfortunately, there's no way I can think of to quickly extract the number of bits written and the number of bytes read and such
			var strLen = string.length|0, u8Len = u8arr.length|0;
			if (strLen < (u8Len >> 1)) { // in most circumstances, this means its safe. there are still edge-cases which are possible
				// in many circumstances, we can use the faster native TextEncoder
				var res8 = globalTextEncoderInstance["encode"](string);
				var res8Len = res8.length|0;
				if (res8Len < u8Len) { // if we dont have to worry about read/written
					u8arr.set( res8 ); // every browser that supports TextEncoder also supports typedarray.prototype.set
					return {
						"read": strLen,
						"written": res8.length|0
					};
				}
			}
			return polyfill_encodeInto(string, u8arr);
		};
	}
})(typeof global == "" + void 0 ? typeof self == "" + void 0 ? this : self : global);
}

/* Blob.js
 * A Blob, File, FileReader & URL implementation.
 * 2019-04-19
 *
 * By Eli Grey, http://eligrey.com
 * By Jimmy Wärting, https://github.com/jimmywarting
 * License: MIT
 *   See https://github.com/eligrey/Blob.js/blob/master/LICENSE.md
 */

;(function () {
  var global = typeof window === 'object'
      ? window : typeof self === 'object'
      ? self : this

  var BlobBuilder = global.BlobBuilder
    || global.WebKitBlobBuilder
    || global.MSBlobBuilder
    || global.MozBlobBuilder

  global.URL = global.URL || global.webkitURL || function (href, a) {
  	a = document.createElement('a')
  	a.href = href
  	return a
  }

  var origBlob = global.Blob
  var createObjectURL = URL.createObjectURL
  var revokeObjectURL = URL.revokeObjectURL
  var strTag = global.Symbol && global.Symbol.toStringTag
  var blobSupported = false
  var blobSupportsArrayBufferView = false
  var arrayBufferSupported = !!global.ArrayBuffer
  var blobBuilderSupported = BlobBuilder
    && BlobBuilder.prototype.append
    && BlobBuilder.prototype.getBlob

  try {
    // Check if Blob constructor is supported
    blobSupported = new Blob(['ä']).size === 2

    // Check if Blob constructor supports ArrayBufferViews
    // Fails in Safari 6, so we need to map to ArrayBuffers there.
    blobSupportsArrayBufferView = new Blob([new Uint8Array([1, 2])]).size === 2
  } catch (e) {}

  /**
   * Helper function that maps ArrayBufferViews to ArrayBuffers
   * Used by BlobBuilder constructor and old browsers that didn't
   * support it in the Blob constructor.
   */
  function mapArrayBufferViews (ary) {
    return ary.map(function (chunk) {
      if (chunk.buffer instanceof ArrayBuffer) {
        var buf = chunk.buffer

        // if this is a subarray, make a copy so we only
        // include the subarray region from the underlying buffer
        if (chunk.byteLength !== buf.byteLength) {
          var copy = new Uint8Array(chunk.byteLength)
          copy.set(new Uint8Array(buf, chunk.byteOffset, chunk.byteLength))
          buf = copy.buffer
        }

        return buf
      }

      return chunk
    })
  }

  function BlobBuilderConstructor (ary, options) {
    options = options || {}

    var bb = new BlobBuilder()
    mapArrayBufferViews(ary).forEach(function (part) {
      bb.append(part)
    })

    return options.type ? bb.getBlob(options.type) : bb.getBlob()
  }

  function BlobConstructor (ary, options) {
    return new origBlob(mapArrayBufferViews(ary), options || {})
  }

  if (global.Blob) {
    BlobBuilderConstructor.prototype = Blob.prototype
    BlobConstructor.prototype = Blob.prototype
  }



  /********************************************************/
  /*               String Encoder fallback                */
  /********************************************************/
  function stringEncode (string) {
    var pos = 0
    var len = string.length
    var Arr = global.Uint8Array || Array // Use byte array when possible

    var at = 0  // output position
    var tlen = Math.max(32, len + (len >> 1) + 7)  // 1.5x size
    var target = new Arr((tlen >> 3) << 3)  // ... but at 8 byte offset

    while (pos < len) {
      var value = string.charCodeAt(pos++)
      if (value >= 0xd800 && value <= 0xdbff) {
        // high surrogate
        if (pos < len) {
          var extra = string.charCodeAt(pos)
          if ((extra & 0xfc00) === 0xdc00) {
            ++pos
            value = ((value & 0x3ff) << 10) + (extra & 0x3ff) + 0x10000
          }
        }
        if (value >= 0xd800 && value <= 0xdbff) {
          continue  // drop lone surrogate
        }
      }

      // expand the buffer if we couldn't write 4 bytes
      if (at + 4 > target.length) {
        tlen += 8  // minimum extra
        tlen *= (1.0 + (pos / string.length) * 2)  // take 2x the remaining
        tlen = (tlen >> 3) << 3  // 8 byte offset

        var update = new Uint8Array(tlen)
        update.set(target)
        target = update
      }

      if ((value & 0xffffff80) === 0) {  // 1-byte
        target[at++] = value  // ASCII
        continue
      } else if ((value & 0xfffff800) === 0) {  // 2-byte
        target[at++] = ((value >> 6) & 0x1f) | 0xc0
      } else if ((value & 0xffff0000) === 0) {  // 3-byte
        target[at++] = ((value >> 12) & 0x0f) | 0xe0
        target[at++] = ((value >> 6) & 0x3f) | 0x80
      } else if ((value & 0xffe00000) === 0) {  // 4-byte
        target[at++] = ((value >> 18) & 0x07) | 0xf0
        target[at++] = ((value >> 12) & 0x3f) | 0x80
        target[at++] = ((value >> 6) & 0x3f) | 0x80
      } else {
        // FIXME: do we care
        continue
      }

      target[at++] = (value & 0x3f) | 0x80
    }

    return target.slice(0, at)
  }

  /********************************************************/
  /*               String Decoder fallback                */
  /********************************************************/
  function stringDecode (buf) {
    var end = buf.length
    var res = []

    var i = 0
    while (i < end) {
      var firstByte = buf[i]
      var codePoint = null
      var bytesPerSequence = (firstByte > 0xEF) ? 4
        : (firstByte > 0xDF) ? 3
          : (firstByte > 0xBF) ? 2
            : 1

      if (i + bytesPerSequence <= end) {
        var secondByte, thirdByte, fourthByte, tempCodePoint

        switch (bytesPerSequence) {
          case 1:
            if (firstByte < 0x80) {
              codePoint = firstByte
            }
            break
          case 2:
            secondByte = buf[i + 1]
            if ((secondByte & 0xC0) === 0x80) {
              tempCodePoint = (firstByte & 0x1F) << 0x6 | (secondByte & 0x3F)
              if (tempCodePoint > 0x7F) {
                codePoint = tempCodePoint
              }
            }
            break
          case 3:
            secondByte = buf[i + 1]
            thirdByte = buf[i + 2]
            if ((secondByte & 0xC0) === 0x80 && (thirdByte & 0xC0) === 0x80) {
              tempCodePoint = (firstByte & 0xF) << 0xC | (secondByte & 0x3F) << 0x6 | (thirdByte & 0x3F)
              if (tempCodePoint > 0x7FF && (tempCodePoint < 0xD800 || tempCodePoint > 0xDFFF)) {
                codePoint = tempCodePoint
              }
            }
            break
          case 4:
            secondByte = buf[i + 1]
            thirdByte = buf[i + 2]
            fourthByte = buf[i + 3]
            if ((secondByte & 0xC0) === 0x80 && (thirdByte & 0xC0) === 0x80 && (fourthByte & 0xC0) === 0x80) {
              tempCodePoint = (firstByte & 0xF) << 0x12 | (secondByte & 0x3F) << 0xC | (thirdByte & 0x3F) << 0x6 | (fourthByte & 0x3F)
              if (tempCodePoint > 0xFFFF && tempCodePoint < 0x110000) {
                codePoint = tempCodePoint
              }
            }
        }
      }

      if (codePoint === null) {
        // we did not generate a valid codePoint so insert a
        // replacement char (U+FFFD) and advance only 1 byte
        codePoint = 0xFFFD
        bytesPerSequence = 1
      } else if (codePoint > 0xFFFF) {
        // encode to utf16 (surrogate pair dance)
        codePoint -= 0x10000
        res.push(codePoint >>> 10 & 0x3FF | 0xD800)
        codePoint = 0xDC00 | codePoint & 0x3FF
      }

      res.push(codePoint)
      i += bytesPerSequence
    }

    var len = res.length
    var str = ''
    var i = 0

    while (i < len) {
      str += String.fromCharCode.apply(String, res.slice(i, i += 0x1000))
    }

    return str
  }

  // string -> buffer
  var textEncode = typeof TextEncoder === 'function'
    ? TextEncoder.prototype.encode.bind(new TextEncoder())
    : stringEncode

  // buffer -> string
  var textDecode = typeof TextDecoder === 'function'
    ? TextDecoder.prototype.decode.bind(new TextDecoder())
    : stringDecode

  function FakeBlobBuilder () {
    function isDataView (obj) {
      return obj && DataView.prototype.isPrototypeOf(obj)
    }
    function bufferClone (buf) {
      var view = new Array(buf.byteLength)
      var array = new Uint8Array(buf)
      var i = view.length
      while (i--) {
        view[i] = array[i]
      }
      return view
    }
    function array2base64 (input) {
      var byteToCharMap = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='

      var output = []

      for (var i = 0; i < input.length; i += 3) {
        var byte1 = input[i]
        var haveByte2 = i + 1 < input.length
        var byte2 = haveByte2 ? input[i + 1] : 0
        var haveByte3 = i + 2 < input.length
        var byte3 = haveByte3 ? input[i + 2] : 0

        var outByte1 = byte1 >> 2
        var outByte2 = ((byte1 & 0x03) << 4) | (byte2 >> 4)
        var outByte3 = ((byte2 & 0x0F) << 2) | (byte3 >> 6)
        var outByte4 = byte3 & 0x3F

        if (!haveByte3) {
          outByte4 = 64

          if (!haveByte2) {
            outByte3 = 64
          }
        }

        output.push(
          byteToCharMap[outByte1], byteToCharMap[outByte2],
          byteToCharMap[outByte3], byteToCharMap[outByte4]
        )
      }

      return output.join('')
    }

    var create = Object.create || function (a) {
      function c () {}
      c.prototype = a
      return new c()
    }

    if (arrayBufferSupported) {
      var viewClasses = [
        '[object Int8Array]',
        '[object Uint8Array]',
        '[object Uint8ClampedArray]',
        '[object Int16Array]',
        '[object Uint16Array]',
        '[object Int32Array]',
        '[object Uint32Array]',
        '[object Float32Array]',
        '[object Float64Array]'
      ]

      var isArrayBufferView = ArrayBuffer.isView || function (obj) {
        return obj && viewClasses.indexOf(Object.prototype.toString.call(obj)) > -1
      }
    }

    function concatTypedarrays (chunks) {
      var size = 0
      var i = chunks.length, l
      while (i--) { size += chunks[i].length }
      var b = new Uint8Array(size)
      var offset = 0
      for (i = 0, l = chunks.length; i < l; i++) {
        var chunk = chunks[i]
        b.set(chunk, offset)
        offset += chunk.byteLength || chunk.length
      }

      return b
    }

    /********************************************************/
    /*                   Blob constructor                   */
    /********************************************************/
    function Blob (chunks, opts) {
      chunks = chunks || []
      opts = opts == null ? {} : opts
      for (var i = 0, len = chunks.length; i < len; i++) {
        var chunk = chunks[i]
        if (chunk instanceof Blob) {
          chunks[i] = chunk._buffer
        } else if (typeof chunk === 'string') {
          chunks[i] = textEncode(chunk)
        } else if (arrayBufferSupported && (ArrayBuffer.prototype.isPrototypeOf(chunk) || isArrayBufferView(chunk))) {
          chunks[i] = bufferClone(chunk)
        } else if (arrayBufferSupported && isDataView(chunk)) {
          chunks[i] = bufferClone(chunk.buffer)
        } else {
          chunks[i] = textEncode(String(chunk))
        }
      }

      this._buffer = global.Uint8Array
        ? concatTypedarrays(chunks)
        : [].concat.apply([], chunks)
      this.size = this._buffer.length

      this.type = opts.type || ''
      if (/[^\u0020-\u007E]/.test(this.type)) {
        this.type = ''
      } else {
        this.type = this.type.toLowerCase()
      }
    }

    Blob.prototype.arrayBuffer = function () {
      // edbrowse: an ArrayBuffer as promised, not the Uint8Array itself
      return Promise.resolve(Uint8Array.from(this._buffer).buffer)
    }

    Blob.prototype.text = function () {
      return Promise.resolve(textDecode(this._buffer))
    }

    // edbrowse: the bytes as a Uint8Array
    Blob.prototype.bytes = function () {
      return Promise.resolve(Uint8Array.from(this._buffer))
    }

    Blob.prototype.slice = function (start, end, type) {
      var slice = this._buffer.slice(start || 0, end || this._buffer.length)
      return new Blob([slice], {type: type})
    }

    Blob.prototype.toString = function () {
      return '[object Blob]'
    }

    /********************************************************/
    /*                   File constructor                   */
    /********************************************************/
    function File (chunks, name, opts) {
      opts = opts || {}
      var a = Blob.call(this, chunks, opts) || this
      a.name = name.replace(/\//g, ':')
      a.lastModifiedDate = opts.lastModified ? new Date(opts.lastModified) : new Date()
      a.lastModified = +a.lastModifiedDate

      return a
    }

    File.prototype = create(Blob.prototype)
    File.prototype.constructor = File

    if (Object.setPrototypeOf) {
      Object.setPrototypeOf(File, Blob)
    } else {
      try { File.__proto__ = Blob } catch (e) {}
    }

    File.prototype.toString = function () {
      return '[object File]'
    }

    /********************************************************/
    /*                FileReader constructor                */
    /********************************************************/
    function FileReader () {
    	if (!(this instanceof FileReader)) {
        throw new TypeError("Failed to construct 'FileReader': Please use the 'new' operator, this DOM object constructor cannot be called as a function.")
      }

    	// edbrowse: the listeners are kept here, not in a document fragment,
    	// so that the event has this reader as its target.
    	// reader.onload = function(e) { use(e.target.result) } is the usual way.
    	var listeners = {}
    	this.addEventListener = function (type, f) {
    		var l = listeners[type] || (listeners[type] = [])
    		if (f && l.indexOf(f) < 0) l.push(f)
    	}
    	this.removeEventListener = function (type, f) {
    		var l = listeners[type], i = l ? l.indexOf(f) : -1
    		if (i >= 0) l.splice(i, 1)
    	}
    	this.dispatchEvent = function (evt) {
    		evt.target = evt.currentTarget = this
    		var local = this['on' + evt.type]
    		if (typeof local === 'function') local.call(this, evt)
    		var l = (listeners[evt.type] || []).slice()
    		for (var i = 0; i < l.length; ++i) {
    			if (typeof l[i] === 'function') l[i].call(this, evt)
    			else l[i].handleEvent(evt)
    		}
    		return true
    	}
    }

    function _read (fr, blob, kind) {
    	if (!(blob instanceof Blob)) {
        throw new TypeError("Failed to execute '" + kind + "' on 'FileReader': parameter 1 is not of type 'Blob'.")
      }

    	fr.result = ''

    	setTimeout(function () {
    		this.readyState = FileReader.LOADING
    		fr.dispatchEvent(new Event('load'))
    		fr.dispatchEvent(new Event('loadend'))
    	})
    }

    FileReader.EMPTY = 0
    FileReader.LOADING = 1
    FileReader.DONE = 2
    FileReader.prototype.error = null
    FileReader.prototype.onabort = null
    FileReader.prototype.onerror = null
    FileReader.prototype.onload = null
    FileReader.prototype.onloadend = null
    FileReader.prototype.onloadstart = null
    FileReader.prototype.onprogress = null

    FileReader.prototype.readAsDataURL = function (blob) {
    	_read(this, blob, 'readAsDataURL')
    	this.result = 'data:' + blob.type + ';base64,' + array2base64(blob._buffer)
    }

    FileReader.prototype.readAsText = function (blob) {
    	_read(this, blob, 'readAsText')
    	this.result = textDecode(blob._buffer)
    }

    FileReader.prototype.readAsArrayBuffer = function (blob) {
      _read(this, blob, 'readAsText')
      // edbrowse: just the bytes of this blob, not the whole buffer behind them
      this.result = Uint8Array.from(blob._buffer).buffer
    }

    FileReader.prototype.abort = function () {}

    /********************************************************/
    /*                         URL                          */
    /********************************************************/
    URL.createObjectURL = function (blob) {
      return blob instanceof Blob
        ? 'data:' + blob.type + ';base64,' + array2base64(blob._buffer)
        : createObjectURL.call(URL, blob)
    }

    URL.revokeObjectURL = function (url) {
      revokeObjectURL && revokeObjectURL.call(URL, url)
    }

    /********************************************************/
    /*                         XHR                          */
    /********************************************************/
    var _send = global.XMLHttpRequest && global.XMLHttpRequest.prototype.send
    if (_send) {
      XMLHttpRequest.prototype.send = function (data) {
        if (data instanceof Blob) {
          this.setRequestHeader('Content-Type', data.type)
          _send.call(this, textDecode(data._buffer))
        } else {
          _send.call(this, data)
        }
      }
    }

    global.FileReader = FileReader
    global.File = File
    global.Blob = Blob
  }

  function fixFileAndXHR () {
    var isIE = !!global.ActiveXObject || (
      '-ms-scroll-limit' in document.documentElement.style &&
      '-ms-ime-align' in document.documentElement.style
    )

    // Monkey patched
    // IE don't set Content-Type header on XHR whose body is a typed Blob
    // https://developer.microsoft.com/en-us/microsoft-edge/platform/issues/6047383
    var _send = global.XMLHttpRequest && global.XMLHttpRequest.prototype.send
    if (isIE && _send) {
      XMLHttpRequest.prototype.send = function (data) {
        if (data instanceof Blob) {
          this.setRequestHeader('Content-Type', data.type)
          _send.call(this, data)
        } else {
          _send.call(this, data)
        }
      }
    }

    try {
      new File([], '')
    } catch (e) {
      try {
        var klass = new Function('class File extends Blob {' +
          'constructor(chunks, name, opts) {' +
            'opts = opts || {};' +
            'super(chunks, opts || {});' +
            'this.name = name.replace(/\//g, ":");' +
            'this.lastModifiedDate = opts.lastModified ? new Date(opts.lastModified) : new Date();' +
            'this.lastModified = +this.lastModifiedDate;' +
          '}};' +
          'return new File([], ""), File'
        )()
        global.File = klass
      } catch (e) {
        var klass = function (b, d, c) {
          var blob = new Blob(b, c)
          var t = c && void 0 !== c.lastModified ? new Date(c.lastModified) : new Date()

          blob.name = d.replace(/\//g, ':')
          blob.lastModifiedDate = t
          blob.lastModified = +t
          blob.toString = function () {
            return '[object File]'
          }

          if (strTag) {
            blob[strTag] = 'File'
          }

          return blob
        }
        global.File = klass
      }
    }
  }

  if (blobSupported) {
    fixFileAndXHR()
    global.Blob = blobSupportsArrayBufferView ? global.Blob : BlobConstructor
  } else if (blobBuilderSupported) {
    fixFileAndXHR()
    global.Blob = BlobBuilderConstructor
  } else {
    FakeBlobBuilder()
  }

  if (strTag) {
    File.prototype[strTag] = 'File'
    Blob.prototype[strTag] = 'Blob'
    FileReader.prototype[strTag] = 'FileReader'
  }

  var blob = global.Blob.prototype
  var stream

  function promisify(obj) {
    return new Promise(function(resolve, reject) {
      obj.onload =
      obj.onerror = function(evt) {
        obj.onload =
        obj.onerror = null

        evt.type === 'load'
          ? resolve(obj.result || obj)
          : reject(new Error('Failed to read the blob/file'))
      }
    })
  }


  // edbrowse: the whole blob as one chunk
  stream = function stream() {
    var blob = this
    return new ReadableStream({
      type: 'bytes',
      pull: function (controller) {
        return blob.arrayBuffer().then(function (buffer) {
          if (buffer.byteLength) controller.enqueue(new Uint8Array(buffer))
          controller.close()
        })
      }
    })
  }

  if (!blob.arrayBuffer) {
    blob.arrayBuffer = function arrayBuffer() {
      var fr = new FileReader()
      fr.readAsArrayBuffer(this)
      return promisify(fr)
    }
  }

  if (!blob.text) {
    blob.text = function text() {
      var fr = new FileReader()
      fr.readAsText(this)
      return promisify(fr)
    }
  }

  if (!blob.stream) {
    blob.stream = stream
  }
})();

/**!
 * url-search-params-polyfill
 *
 * @author Jerry Bendy (https://github.com/jerrybendy)
 * @licence MIT
 */

(function(self) {
    'use strict';

    var nativeURLSearchParams = (function() {
            // #41 Fix issue in RN
            try {
                if (self.URLSearchParams && (new self.URLSearchParams('foo=bar')).get('foo') === 'bar') {
                    return self.URLSearchParams;
                }
            } catch (e) {}
            return null;
        })(),
        isSupportObjectConstructor = nativeURLSearchParams && (new nativeURLSearchParams({a: 1})).toString() === 'a=1',
        // There is a bug in safari 10.1 (and earlier) that incorrectly decodes `%2B` as an empty space and not a plus.
        decodesPlusesCorrectly = nativeURLSearchParams && (new nativeURLSearchParams('s=%2B').get('s') === '+'),
        __URLSearchParams__ = "__URLSearchParams__",
        // Fix bug in Edge which cannot encode ' &' correctly
        encodesAmpersandsCorrectly = nativeURLSearchParams ? (function() {
            var ampersandTest = new nativeURLSearchParams();
            ampersandTest.append('s', ' &');
            return ampersandTest.toString() === 's=+%26';
        })() : true,
        prototype = URLSearchParamsPolyfill.prototype,
        iterable = !!(self.Symbol && self.Symbol.iterator);

    if (nativeURLSearchParams && isSupportObjectConstructor && decodesPlusesCorrectly && encodesAmpersandsCorrectly) {
        return;
    }


    /**
     * Make a URLSearchParams instance
     *
     * @param {object|string|URLSearchParams} search
     * @constructor
     */
    function URLSearchParamsPolyfill(search) {
        search = search || "";

        // support construct object with another URLSearchParams instance
        if (search instanceof URLSearchParams || search instanceof URLSearchParamsPolyfill) {
            search = search.toString();
        }
        this [__URLSearchParams__] = parseToDict(search);
    }


    /**
     * Appends a specified key/value pair as a new search parameter.
     *
     * @param {string} name
     * @param {string} value
     */
    prototype.append = function(name, value) {
        appendTo(this [__URLSearchParams__], name, value);
    };

    /**
     * Deletes the given search parameter, and its associated value,
     * from the list of all search parameters.
     *
     * @param {string} name
     */
    prototype['delete'] = function(name) {
        delete this [__URLSearchParams__] [name];
    };

    /**
     * Returns the first value associated to the given search parameter.
     *
     * @param {string} name
     * @returns {string|null}
     */
    prototype.get = function(name) {
        var dict = this [__URLSearchParams__];
        return this.has(name) ? dict[name][0] : null;
    };

    /**
     * Returns all the values association with a given search parameter.
     *
     * @param {string} name
     * @returns {Array}
     */
    prototype.getAll = function(name) {
        var dict = this [__URLSearchParams__];
        return this.has(name) ? dict [name].slice(0) : [];
    };

    /**
     * Returns a Boolean indicating if such a search parameter exists.
     *
     * @param {string} name
     * @returns {boolean}
     */
    prototype.has = function(name) {
        return hasOwnProperty(this [__URLSearchParams__], name);
    };

    /**
     * Sets the value associated to a given search parameter to
     * the given value. If there were several values, delete the
     * others.
     *
     * @param {string} name
     * @param {string} value
     */
    prototype.set = function set(name, value) {
        this [__URLSearchParams__][name] = ['' + value];
    };

    /**
     * Returns a string containg a query string suitable for use in a URL.
     *
     * @returns {string}
     */
    prototype.toString = function() {
        var dict = this[__URLSearchParams__], query = [], i, key, name, value;
        for (key in dict) {
            name = encode(key);
            for (i = 0, value = dict[key]; i < value.length; i++) {
                query.push(name + '=' + encode(value[i]));
            }
        }
        return query.join('&');
    };

    // There is a bug in Safari 10.1 and `Proxy`ing it is not enough.
    var forSureUsePolyfill = !decodesPlusesCorrectly;
    var useProxy = (!forSureUsePolyfill && nativeURLSearchParams && !isSupportObjectConstructor && self.Proxy);
    var propValue; 
    if (useProxy) {
        // Safari 10.0 doesn't support Proxy, so it won't extend URLSearchParams on safari 10.0
        propValue = new Proxy(nativeURLSearchParams, {
            construct: function (target, args) {
                return new target((new URLSearchParamsPolyfill(args[0]).toString()));
            }
        })
        // Chrome <=60 .toString() on a function proxy got error "Function.prototype.toString is not generic"
        propValue.toString = Function.prototype.toString.bind(URLSearchParamsPolyfill);
    } else {
        propValue = URLSearchParamsPolyfill;
    }
    /*
     * Apply polifill to global object and append other prototype into it
     */
    // edbrowse: changeable, as the other classes of the window are
    Object.defineProperty(self, 'URLSearchParams', {
        value: propValue, writable: true, configurable: true
    });

    var USPProto = self.URLSearchParams.prototype;

    USPProto.polyfill = true;

    /**
     *
     * @param {function} callback
     * @param {object} thisArg
     */
    USPProto.forEach = USPProto.forEach || function(callback, thisArg) {
        var dict = parseToDict(this.toString());
        Object.getOwnPropertyNames(dict).forEach(function(name) {
            dict[name].forEach(function(value) {
                callback.call(thisArg, value, name, this);
            }, this);
        }, this);
    };

    /**
     * Sort all name-value pairs
     */
    USPProto.sort = USPProto.sort || function() {
        var dict = parseToDict(this.toString()), keys = [], k, i, j;
        for (k in dict) {
            keys.push(k);
        }
        keys.sort();

        for (i = 0; i < keys.length; i++) {
            this['delete'](keys[i]);
        }
        for (i = 0; i < keys.length; i++) {
            var key = keys[i], values = dict[key];
            for (j = 0; j < values.length; j++) {
                this.append(key, values[j]);
            }
        }
    };

    /**
     * Returns an iterator allowing to go through all keys of
     * the key/value pairs contained in this object.
     *
     * @returns {function}
     */
    USPProto.keys = USPProto.keys || function() {
        var items = [];
        this.forEach(function(item, name) {
            items.push(name);
        });
        return makeIterator(items);
    };

    /**
     * Returns an iterator allowing to go through all values of
     * the key/value pairs contained in this object.
     *
     * @returns {function}
     */
    USPProto.values = USPProto.values || function() {
        var items = [];
        this.forEach(function(item) {
            items.push(item);
        });
        return makeIterator(items);
    };

    /**
     * Returns an iterator allowing to go through all key/value
     * pairs contained in this object.
     *
     * @returns {function}
     */
    USPProto.entries = USPProto.entries || function() {
        var items = [];
        this.forEach(function(item, name) {
            items.push([name, item]);
        });
        return makeIterator(items);
    };


    if (iterable) {
        USPProto[self.Symbol.iterator] = USPProto[self.Symbol.iterator] || USPProto.entries;
    }


    function encode(str) {
        var replace = {
            '!': '%21',
            "'": '%27',
            '(': '%28',
            ')': '%29',
            '~': '%7E',
            '%20': '+',
            '%00': '\x00'
        };
        return encodeURIComponent(str).replace(/[!'\(\)~]|%20|%00/g, function(match) {
            return replace[match];
        });
    }

    function decode(str) {
        return str
            .replace(/[ +]/g, '%20')
            .replace(/(%[a-f0-9]{2})+/ig, function(match) {
                return decodeURIComponent(match);
            });
    }

    function makeIterator(arr) {
        var iterator = {
            next: function() {
                var value = arr.shift();
                return {done: value === undefined, value: value};
            }
        };

        if (iterable) {
            iterator[self.Symbol.iterator] = function() {
                return iterator;
            };
        }

        return iterator;
    }

    function parseToDict(search) {
        var dict = {};

        if (typeof search === "object") {
            // if `search` is an array, treat it as a sequence
            if (isArray(search)) {
                for (var i = 0; i < search.length; i++) {
                    var item = search[i];
                    if (isArray(item) && item.length === 2) {
                        appendTo(dict, item[0], item[1]);
                    } else {
                        throw new TypeError("Failed to construct 'URLSearchParams': Sequence initializer must only contain pair elements");
                    }
                }

            } else {
                for (var key in search) {
                    if (search.hasOwnProperty(key)) {
                        appendTo(dict, key, search[key]);
                    }
                }
            }

        } else {
            // remove first '?'
            if (search.indexOf("?") === 0) {
                search = search.slice(1);
            }

            var pairs = search.split("&");
            for (var j = 0; j < pairs.length; j++) {
                var value = pairs [j],
                    index = value.indexOf('=');

                if (-1 < index) {
                    appendTo(dict, decode(value.slice(0, index)), decode(value.slice(index + 1)));

                } else {
                    if (value) {
                        appendTo(dict, decode(value), '');
                    }
                }
            }
        }

        return dict;
    }

    function appendTo(dict, name, value) {
        var val = typeof value === 'string' ? value : (
            value !== null && value !== undefined && typeof value.toString === 'function' ? value.toString() : JSON.stringify(value)
        );

        // #47 Prevent using `hasOwnProperty` as a property name
        if (hasOwnProperty(dict, name)) {
            dict[name].push(val);
        } else {
            dict[name] = [val];
        }
    }

    function isArray(val) {
        return !!val && '[object Array]' === Object.prototype.toString.call(val);
    }

    function hasOwnProperty(obj, prop) {
        return Object.prototype.hasOwnProperty.call(obj, prop);
    }

})(typeof global !== 'undefined' ? global : (typeof window !== 'undefined' ? window : this));

// https://raw.githubusercontent.com/jimmywarting/FormData/master/FormData.js
// jimmy@warting.se
// edbrowse: inside a function, so that its helpers are not properties of the window
;(function() {

/* formdata-polyfill. MIT License. Jimmy Wärting <https://jimmy.warting.se/opensource> */

/* global FormData self Blob File */
/* eslint-disable no-inner-declarations */

if (typeof Blob !== 'undefined' && (typeof FormData === 'undefined' || !FormData.prototype.keys)) {
  const global = typeof globalThis === 'object'
    ? globalThis
    : typeof window === 'object'
      ? window
      : typeof self === 'object' ? self : this

  // keep a reference to native implementation
  const _FormData = global.FormData

  // To be monkey patched
  const _sendBeacon = global.navigator && global.navigator.sendBeacon
  // Might be a worker thread...
  const _match = global.Element && global.Element.prototype

  // Unable to patch Request/Response constructor correctly #109
  // only way is to use ES6 class extend
  // https://github.com/babel/babel/issues/1966

  const stringTag = global.Symbol && Symbol.toStringTag

  // Add missing stringTags to blob and files
  if (stringTag) {
    if (!Blob.prototype[stringTag]) {
      Blob.prototype[stringTag] = 'Blob'
    }

    if ('File' in global && !File.prototype[stringTag]) {
      File.prototype[stringTag] = 'File'
    }
  }

  // Fix so you can construct your own File
  try {
    new File([], '') // eslint-disable-line
  } catch (a) {
    global.File = function File (b, d, c) {
      const blob = new Blob(b, c || {})
      const t = c && void 0 !== c.lastModified ? new Date(c.lastModified) : new Date()

      Object.defineProperties(blob, {
        name: {
          value: d
        },
        lastModified: {
          value: +t
        },
        toString: {
          value () {
            return '[object File]'
          }
        }
      })

      if (stringTag) {
        Object.defineProperty(blob, stringTag, {
          value: 'File'
        })
      }

      return blob
    }
  }

  function ensureArgs (args, expected) {
    if (args.length < expected) {
      throw new TypeError(`${expected} argument required, but only ${args.length} present.`)
    }
  }

  /**
   * @param {string} name
   * @param {string | undefined} filename
   * @returns {[string, File|string]}
   */
  function normalizeArgs (name, value, filename) {
    if (value instanceof Blob) {
      filename = filename !== undefined
      ? String(filename + '')
      : typeof value.name === 'string'
      ? value.name
      : 'blob'

      if (value.name !== filename || Object.prototype.toString.call(value) === '[object Blob]') {
        value = new File([value], filename)
      }
      return [String(name), value]
    }
    return [String(name), String(value)]
  }

  // normalize line feeds for textarea
  // https://html.spec.whatwg.org/multipage/form-elements.html#textarea-line-break-normalisation-transformation
  function normalizeLinefeeds (value) {
    return value.replace(/\r?\n|\r/g, '\r\n')
  }

  /**
   * @template T
   * @param {ArrayLike<T>} arr
   * @param {{ (elm: T): void; }} cb
   */
  function each (arr, cb) {
    for (let i = 0; i < arr.length; i++) {
      cb(arr[i])
    }
  }

  const escape = str => str.replace(/\n/g, '%0A').replace(/\r/g, '%0D').replace(/"/g, '%22')

  /**
   * @implements {Iterable}
   */
  class FormDataPolyfill {
    /**
     * FormData class
     *
     * @param {HTMLFormElement=} form
     */
    constructor (form) {
      /** @type {[string, string|File][]} */
      this._data = []

      const self = this
      form && each(form.elements, (/** @type {HTMLInputElement} */ elm) => {
        if (
          !elm.name ||
          elm.disabled ||
          elm.type === 'submit' ||
          elm.type === 'button' ||
          elm.matches('form fieldset[disabled] *')
        ) return

        if (elm.type === 'file') {
          const files = elm.files && elm.files.length
            ? elm.files
            : [new File([], '', { type: 'application/octet-stream' })] // #78

          each(files, file => {
            self.append(elm.name, file)
          })
        } else if (elm.type === 'select-multiple' || elm.type === 'select-one') {
          each(elm.options, opt => {
            !opt.disabled && opt.selected && self.append(elm.name, opt.value)
          })
        } else if (elm.type === 'checkbox' || elm.type === 'radio') {
          if (elm.checked) self.append(elm.name, elm.value)
        } else {
          const value = elm.type === 'textarea' ? normalizeLinefeeds(elm.value) : elm.value
          self.append(elm.name, value)
        }
      })
    }

    /**
     * Append a field
     *
     * @param   {string}           name      field name
     * @param   {string|Blob|File} value     string / blob / file
     * @param   {string=}          filename  filename to use with blob
     * @return  {undefined}
     */
    append (name, value, filename) {
      ensureArgs(arguments, 2)
      this._data.push(normalizeArgs(name, value, filename))
    }

    /**
     * Delete all fields values given name
     *
     * @param   {string}  name  Field name
     * @return  {undefined}
     */
    delete (name) {
      ensureArgs(arguments, 1)
      const result = []
      name = String(name)

      each(this._data, entry => {
        entry[0] !== name && result.push(entry)
      })

      this._data = result
    }

    /**
     * Iterate over all fields as [name, value]
     *
     * @return {Iterator}
     */
    * entries () {
      for (var i = 0; i < this._data.length; i++) {
        yield this._data[i]
      }
    }

    /**
     * Iterate over all fields
     *
     * @param   {Function}  callback  Executed for each item with parameters (value, name, thisArg)
     * @param   {Object=}   thisArg   `this` context for callback function
     */
    forEach (callback, thisArg) {
      ensureArgs(arguments, 1)
      for (const [name, value] of this) {
        callback.call(thisArg, value, name, this)
      }
    }

    /**
     * Return first field value given name
     * or null if non existent
     *
     * @param   {string}  name      Field name
     * @return  {string|File|null}  value Fields value
     */
    get (name) {
      ensureArgs(arguments, 1)
      const entries = this._data
      name = String(name)
      for (let i = 0; i < entries.length; i++) {
        if (entries[i][0] === name) {
          return entries[i][1]
        }
      }
      return null
    }

    /**
     * Return all fields values given name
     *
     * @param   {string}  name  Fields name
     * @return  {Array}         [{String|File}]
     */
    getAll (name) {
      ensureArgs(arguments, 1)
      const result = []
      name = String(name)
      each(this._data, data => {
        data[0] === name && result.push(data[1])
      })

      return result
    }

    /**
     * Check for field name existence
     *
     * @param   {string}   name  Field name
     * @return  {boolean}
     */
    has (name) {
      ensureArgs(arguments, 1)
      name = String(name)
      for (let i = 0; i < this._data.length; i++) {
        if (this._data[i][0] === name) {
          return true
        }
      }
      return false
    }

    /**
     * Iterate over all fields name
     *
     * @return {Iterator}
     */
    * keys () {
      for (const [name] of this) {
        yield name
      }
    }

    /**
     * Overwrite all values given name
     *
     * @param   {string}    name      Filed name
     * @param   {string}    value     Field value
     * @param   {string=}   filename  Filename (optional)
     */
    set (name, value, filename) {
      ensureArgs(arguments, 2)
      name = String(name)
      /** @type {[string, string|File][]} */
      const result = []
      const args = normalizeArgs(name, value, filename)
      let replace = true

      // - replace the first occurrence with same name
      // - discards the remaining with same name
      // - while keeping the same order items where added
      each(this._data, data => {
        data[0] === name
          ? replace && (replace = !result.push(args))
          : result.push(data)
      })

      replace && result.push(args)

      this._data = result
    }

    /**
     * Iterate over all fields
     *
     * @return {Iterator}
     */
    * values () {
      for (const [, value] of this) {
        yield value
      }
    }

    /**
     * Return a native (perhaps degraded) FormData with only a `append` method
     * Can throw if it's not supported
     *
     * @return {FormData}
     */
    ['_asNative'] () {
      const fd = new _FormData()

      for (const [name, value] of this) {
        fd.append(name, value)
      }

      return fd
    }

    /**
     * [_blob description]
     *
     * @return {Blob} [description]
     */
    ['_blob'] () {
        const boundary = '----formdata-polyfill-' + Math.random(),
          chunks = [],
          p = `--${boundary}\r\nContent-Disposition: form-data; name="`
        this.forEach((value, name) => typeof value == 'string'
          ? chunks.push(p + escape(normalizeLinefeeds(name)) + `"\r\n\r\n${normalizeLinefeeds(value)}\r\n`)
          : chunks.push(p + escape(normalizeLinefeeds(name)) + `"; filename="${escape(value.name)}"\r\nContent-Type: ${value.type||"application/octet-stream"}\r\n\r\n`, value, `\r\n`))
        chunks.push(`--${boundary}--`)
        return new Blob(chunks, {
          type: "multipart/form-data; boundary=" + boundary
        })
    }

    /**
     * The class itself is iterable
     * alias for formdata.entries()
     *
     * @return {Iterator}
     */
    [Symbol.iterator] () {
      return this.entries()
    }

    /**
     * Create the default string description.
     *
     * @return  {string} [object FormData]
     */
    toString () {
      return '[object FormData]'
    }
  }

  if (_match && !_match.matches) {
    _match.matches =
      _match.matchesSelector ||
      _match.mozMatchesSelector ||
      _match.msMatchesSelector ||
      _match.oMatchesSelector ||
      _match.webkitMatchesSelector ||
      function (s) {
        var matches = (this.document || this.ownerDocument).querySelectorAll(s)
        var i = matches.length
        while (--i >= 0 && matches.item(i) !== this) {}
        return i > -1
      }
  }

  if (stringTag) {
    /**
     * Create the default string description.
     * It is accessed internally by the Object.prototype.toString().
     */
    FormDataPolyfill.prototype[stringTag] = 'FormData'
  }

  // Patch navigator.sendBeacon to use native FormData
  if (_sendBeacon) {
    global.navigator.sendBeacon = function (url, data) {
      if (data instanceof FormDataPolyfill) {
        data = data['_asNative']()
      }
      return _sendBeacon.call(this, url, data)
    }
  }

  global['FormData'] = FormDataPolyfill
}
})();

// end third party code.
// It assigned its classes to the window; make them unseen, like the others.
for (const k of ["TextEncoder", "TextDecoder", "Blob", "File", "FileReader",
"URLSearchParams", "FormData"])
    odp(window, k, {enumerable: false, writable: true, configurable: true});
sfts(TextEncoder);
sfts(TextDecoder);
swp("MessagePort", mw$.MessagePort)
swp("MessageChannel", mw$.MessageChannel)

/*********************************************************************
The streams api: ReadableStream, WritableStream, TransformStream,
their readers, writers and controllers, the queuing strategies,
and the text encoder and decoder streams.
Each stream keeps its state in an object under a private symbol.
Chunks and sizes are in a queue, and the high water mark holds back
pull() on the reading side and writer.ready on the writing side.
What is missing: byob readers, and thus byobRequest in a byte stream,
which otherwise acts as a default stream; transferring a stream;
CompressionStream and DecompressionStream, which throw and say so at db3.
*********************************************************************/
;(function() {
const $ = Symbol("stream state");
const illegal = () => { throw new TypeError("Illegal constructor"); };
const handled = (p) => (p.catch(eb$voidfunction), p);
// call a function of the source or sink, and always get a promise back
const attempt = (f) => {
    try { return Promise.resolve(f()); } catch(e) { return Promise.reject(e); }
};
const method = (o, name) => {
    const f = o[name];
    if (f === undefined || f === null) return null;
    if (typeof f != "function")
        throw new TypeError(name + " is not a function");
    return f.bind(o);
};
const waterMark = (strategy, dflt) => {
    let h = strategy?.highWaterMark;
    if (h === undefined) return dflt;
    h = Number(h);
    if (isNaN(h) || h < 0) throw new RangeError("invalid highWaterMark");
    return h;
};
const sizer = (strategy) => {
    const f = strategy?.size;
    if (f === undefined) return () => 1;
    if (typeof f != "function") throw new TypeError("size is not a function");
    return (chunk) => {
        const n = Number(f(chunk));
        if (!(n >= 0) || n == Infinity)
            throw new RangeError("invalid chunk size");
        return n;
    };
};

class CountQueuingStrategy {
    constructor(init) { this.highWaterMark = Number(init.highWaterMark); }
    size() { return 1; }
}
class ByteLengthQueuingStrategy {
    constructor(init) { this.highWaterMark = Number(init.highWaterMark); }
    size(chunk) { return chunk.byteLength; }
}

// the reading side

function rsDesired(s) {
    if (s.state == "errored") return null;
    if (s.state == "closed") return 0;
    return s.hwm - s.total;
}
function rsPull(s) {
    if (s.state != "readable" || s.closeReq || !s.started) return;
    if (!(s.reader && s.reader[$].reads.length) && rsDesired(s) <= 0) return;
    if (s.pulling) { s.pullAgain = true; return; }
    s.pulling = true;
    attempt(() => s.pull && s.pull(s.controller)).then(() => {
        s.pulling = false;
        if (s.pullAgain) { s.pullAgain = false; rsPull(s); }
    }, (e) => rsError(s, e));
}
function rsClose(s) {
    s.state = "closed";
    if (!s.reader) return;
    const q = s.reader[$];
    for (const r of q.reads.splice(0)) r.resolve({value: undefined, done: true});
    q.closedResolve();
}
function rsError(s, e) {
    if (s.state != "readable") return;
    s.state = "errored", s.error = e, s.queue = [], s.total = 0;
    if (!s.reader) return;
    const q = s.reader[$];
    for (const r of q.reads.splice(0)) r.reject(e);
    q.closedReject(e);
}
function rsCancel(s, reason) {
    s.disturbed = true;
    if (s.state == "closed") return Promise.resolve();
    if (s.state == "errored") return Promise.reject(s.error);
    s.queue = [], s.total = 0;
    rsClose(s);
    return attempt(() => s.cancel && s.cancel(reason)).then(eb$voidfunction);
}

class ReadableStreamDefaultController {
    constructor() { illegal(); }
    get desiredSize() { return rsDesired(this[$]); }
    close() {
        const s = this[$];
        if (s.closeReq || s.state != "readable")
            throw new TypeError("the stream is closed or errored");
        s.closeReq = true;
        if (!s.queue.length) rsClose(s);
    }
    enqueue(chunk) {
        const s = this[$];
        if (s.closeReq || s.state != "readable")
            throw new TypeError("the stream is closed or errored");
        if (s.reader && s.reader[$].reads.length)
            s.reader[$].reads.shift().resolve({value: chunk, done: false});
        else {
            let n;
            try { n = s.size(chunk); } catch(e) { rsError(s, e); throw e; }
            s.queue.push({chunk, n});
            s.total += n;
        }
        rsPull(s);
    }
    error(e) { rsError(this[$], e); }
}
class ReadableByteStreamController {
    constructor() { illegal(); }
    get byobRequest() { return null; }
    get desiredSize() { return rsDesired(this[$]); }
    enqueue(chunk) {
        if (!ArrayBuffer.isView(chunk))
            throw new TypeError("chunk is not an ArrayBufferView");
        ReadableStreamDefaultController.prototype.enqueue.call(this, chunk);
    }
}
ReadableByteStreamController.prototype.close =
ReadableStreamDefaultController.prototype.close;
ReadableByteStreamController.prototype.error =
ReadableStreamDefaultController.prototype.error;

class ReadableStreamDefaultReader {
    constructor(stream) {
        if (!(stream instanceof ReadableStream))
            throw new TypeError("not a ReadableStream");
        if (stream.locked) throw new TypeError("the stream is locked");
        const s = stream[$], q = {stream: s, reads: []};
        q.closed = handled(new Promise((resolve, reject) => {
            q.closedResolve = resolve, q.closedReject = reject;
        }));
        this[$] = q, s.reader = this;
        if (s.state == "closed") q.closedResolve();
        if (s.state == "errored") q.closedReject(s.error);
    }
    get closed() { return this[$].closed; }
    read() {
        const q = this[$], s = q.stream;
        if (!s) return Promise.reject(new TypeError("the reader was released"));
        s.disturbed = true;
        if (s.state == "errored") return Promise.reject(s.error);
        if (s.queue.length) {
            const {chunk, n} = s.queue.shift();
            s.total = Math.max(s.total - n, 0);
            if (s.closeReq && !s.queue.length) rsClose(s);
            else rsPull(s);
            return Promise.resolve({value: chunk, done: false});
        }
        if (s.state == "closed")
            return Promise.resolve({value: undefined, done: true});
        return new Promise((resolve, reject) => {
            q.reads.push({resolve, reject});
            rsPull(s);
        });
    }
    releaseLock() {
        const q = this[$], s = q.stream;
        if (!s) return;
        const e = new TypeError("the reader was released");
        for (const r of q.reads.splice(0)) r.reject(e);
        if (s.state == "readable") q.closedReject(e);
        else q.closed = handled(Promise.reject(e));
        s.reader = null, q.stream = null;
    }
    cancel(reason) {
        const s = this[$].stream;
        if (!s) return Promise.reject(new TypeError("the reader was released"));
        return rsCancel(s, reason);
    }
}
class ReadableStreamBYOBReader {
    constructor() {
        alert3("streams not implemented: byob reader");
        throw new TypeError("byob readers are not implemented");
    }
    read() { illegal(); }
    releaseLock() { illegal(); }
    cancel() { illegal(); }
}

class ReadableStream {
    constructor(source, strategy) {
        source ??= {};
        if (typeof source != "object")
            throw new TypeError("the source is not an object");
        const bytes = source.type !== undefined;
        if (bytes && String(source.type) != "bytes")
            throw new TypeError("invalid stream type");
        if (bytes && strategy?.size !== undefined)
            throw new RangeError("a byte stream cannot have a size function");
        const s = this[$] = {
            state: "readable", queue: [], total: 0, reader: null,
            started: false, pulling: false, pullAgain: false,
            closeReq: false, disturbed: false,
            hwm: waterMark(strategy, bytes ? 0 : 1),
            size: bytes ? (c) => c.byteLength : sizer(strategy),
            pull: method(source, "pull"), cancel: method(source, "cancel"),
        };
        const start = method(source, "start");
        s.controller = Object.create((bytes ? ReadableByteStreamController :
        ReadableStreamDefaultController).prototype);
        s.controller[$] = s;
        Promise.resolve(start ? start(s.controller) : undefined).then(() => {
            s.started = true;
            rsPull(s);
        }, (e) => rsError(s, e));
    }
    get locked() { return !!this[$].reader; }
    cancel(reason) {
        if (this.locked)
            return Promise.reject(new TypeError("the stream is locked"));
        return rsCancel(this[$], reason);
    }
    getReader(options) {
        if (options?.mode === undefined)
            return new ReadableStreamDefaultReader(this);
        if (String(options.mode) != "byob")
            throw new TypeError("invalid reader mode");
        return new ReadableStreamBYOBReader(this);
    }
    tee() {
        const reader = this.getReader();
        const ctl = [], canceled = [false, false], reasons = [];
        let reading = false, again = false, settle;
        const settled = new Promise((resolve) => settle = resolve);
        const each = (f) => {
            for (let i = 0; i < 2; ++i)
                if (!canceled[i]) try { f(ctl[i]); } catch(e) { }
        };
        const pull = () => {
            if (reading) { again = true; return; }
            reading = true;
            reader.read().then(({value, done}) => {
                reading = false;
                if (done) { each((c) => c.close()); settle(); return; }
                each((c) => c.enqueue(value));
                if (again) { again = false; pull(); }
            }, (e) => { each((c) => c.error(e)); settle(); });
        };
        const branch = (i) => new ReadableStream({
            start(c) { ctl[i] = c; },
            pull,
            cancel(reason) {
                canceled[i] = true, reasons[i] = reason;
                if (canceled[1 - i]) settle(reader.cancel(reasons));
                return settled;
            }
        });
        const pair = [branch(0), branch(1)];
        reader.closed.catch((e) => each((c) => c.error(e)));
        return pair;
    }
    pipeTo(dest, options) {
        if (!(dest instanceof WritableStream))
            return Promise.reject(new TypeError("not a WritableStream"));
        if (this.locked || dest.locked)
            return Promise.reject(new TypeError("the stream is locked"));
        const {preventClose, preventAbort, preventCancel, signal} = options ?? {};
        const rs = this[$], ws = dest[$];
        const reader = this.getReader(), writer = dest.getWriter();
        return new Promise((resolve, reject) => {
            let shutting = false, lastWrite = Promise.resolve();
            const finish = (failed, e) => {
                reader.releaseLock();
                writer.releaseLock();
                if (signal) signal.removeEventListener("abort", onabort);
                failed ? reject(e) : resolve();
            };
            // wait for the last write, take one last action, then settle
            const shutdown = (action, failed, e) => {
                if (shutting) return;
                shutting = true;
                const go = () => attempt(() => action && action()).
                then(() => finish(failed, e), (e2) => finish(true, e2));
                lastWrite.then(go, go);
            };
            const srcError = (e) =>
                shutdown(preventAbort ? null : () => wsAbort(ws, e), true, e);
            const destError = (e) =>
                shutdown(preventCancel ? null : () => rsCancel(rs, e), true, e);
            const onabort = () => {
                const e = signal.reason;
                shutdown(() => Promise.all([
                    preventAbort ? null : wsAbort(ws, e),
                    preventCancel ? null : rsCancel(rs, e)]), true, e);
            };
            if (signal) {
                if (signal.aborted) { onabort(); return; }
                signal.addEventListener("abort", onabort);
            }
            writer.closed.then(() =>
            destError(new TypeError("the destination is closed")), destError);
            const loop = () => {
                if (shutting) return;
                writer.ready.then(() => {
                    if (shutting) return;
                    reader.read().then(({value, done}) => {
                        if (shutting) return;
                        if (done) {
                            shutdown(preventClose || ws.state != "writable" ||
                            ws.closeReq ? null : () => wsClose(ws));
                            return;
                        }
                        lastWrite = handled(writer.write(value));
                        loop();
                    }, srcError);
                }, destError);
            };
            loop();
        });
    }
    pipeThrough(pair, options) {
        if (!(pair?.readable instanceof ReadableStream) ||
        !(pair.writable instanceof WritableStream))
            throw new TypeError("not a readable and writable pair");
        if (this.locked || pair.writable.locked)
            throw new TypeError("the stream is locked");
        handled(this.pipeTo(pair.writable, options));
        return pair.readable;
    }
    values(options) {
        const reader = this.getReader();
        let done = false;
        const end = (v) => Promise.resolve({value: v, done: true});
        return {
            next() {
                if (done) return end();
                return reader.read().then((r) => {
                    if (r.done) { done = true; reader.releaseLock(); }
                    return r;
                }, (e) => { done = true; reader.releaseLock(); throw e; });
            },
            return(v) {
                if (done) return end(v);
                done = true;
                const p = options?.preventCancel ? null : reader.cancel(v);
                reader.releaseLock();
                return Promise.resolve(p).then(() => end(v));
            },
            [Symbol.asyncIterator]() { return this; }
        };
    }
    static from(iterable) {
        const f = iterable?.[Symbol.asyncIterator] ?? iterable?.[Symbol.iterator];
        if (typeof f != "function") throw new TypeError("not iterable");
        const it = f.call(iterable);
        return new ReadableStream({
            pull(c) {
                return Promise.resolve(it.next()).then((r) => {
                    if (r.done) { c.close(); return; }
                    return Promise.resolve(r.value).then((v) => c.enqueue(v));
                });
            },
            cancel(reason) {
                if (it.return)
                    return Promise.resolve(it.return(reason)).then(eb$voidfunction);
            }
        }, {highWaterMark: 0});
    }
}
ReadableStream.prototype[Symbol.asyncIterator] = ReadableStream.prototype.values;

// the writing side

function wsDesired(s) {
    if (s.state == "errored") return null;
    if (s.state == "closed") return 0;
    return s.hwm - s.total;
}
// writer.ready is pending while the queue is full
function wsReady(s) {
    const w = s.writer && s.writer[$];
    if (!w || s.state != "writable") return;
    const full = wsDesired(s) <= 0 && !s.closeReq;
    if (full && !w.readyResolve)
        w.ready = handled(new Promise((resolve, reject) => {
            w.readyResolve = resolve, w.readyReject = reject;
        }));
    if (!full && w.readyResolve) { w.readyResolve(); w.readyResolve = null; }
}
function wsError(s, e) {
    if (s.state != "writable") return;
    s.state = "errored", s.error = e, s.total = 0;
    for (const x of s.queue.splice(0)) x.reject(e);
    if (s.closeReq) { s.closeReq.reject(e); s.closeReq = null; }
    const w = s.writer && s.writer[$];
    if (!w) return;
    w.closedReject(e);
    if (w.readyResolve) { w.readyReject(e); w.readyResolve = null; }
    else w.ready = handled(Promise.reject(e));
}
// write the next chunk, or close when the queue is empty
function wsAdvance(s) {
    if (!s.started || s.busy || s.state != "writable") return;
    const idle = () => {
        s.busy = false;
        if (s.onidle) s.onidle();
    };
    if (s.queue.length) {
        const x = s.queue[0];
        s.busy = true;
        attempt(() => s.write && s.write(x.chunk, s.controller)).then(() => {
            if (s.queue[0] === x) {
                s.queue.shift();
                s.total = Math.max(s.total - x.n, 0);
            }
            x.resolve();
            idle();
            wsReady(s);
            wsAdvance(s);
        }, (e) => { idle(); wsError(s, e); });
        return;
    }
    if (!s.closeReq) return;
    s.busy = true;
    attempt(() => s.close && s.close()).then(() => {
        const c = s.closeReq;
        s.closeReq = null, s.state = "closed";
        idle();
        c.resolve();
        const w = s.writer && s.writer[$];
        if (w) w.closedResolve();
    }, (e) => { idle(); wsError(s, e); });
}
function wsClose(s) {
    return new Promise((resolve, reject) => {
        s.closeReq = {resolve, reject};
        wsReady(s);
        wsAdvance(s);
    });
}
function wsAbort(s, reason) {
    if (s.state != "writable") return Promise.resolve();
    s.abortCtl.abort(reason);
    const busy = s.busy;
    wsError(s, reason);
    const run = () => attempt(() => s.abort && s.abort(reason)).
    then(eb$voidfunction);
    if (!busy) return run();
    // let the write that is under way finish first
    return new Promise((resolve, reject) => {
        s.onidle = () => { s.onidle = null; run().then(resolve, reject); };
    });
}
function wsWrite(s, chunk) {
    if (s.state == "errored") return Promise.reject(s.error);
    if (s.state == "closed" || s.closeReq)
        return Promise.reject(new TypeError("the stream is closed"));
    let n;
    try { n = s.size(chunk); } catch(e) { wsError(s, e); return Promise.reject(e); }
    return new Promise((resolve, reject) => {
        s.queue.push({chunk, n, resolve, reject});
        s.total += n;
        wsReady(s);
        wsAdvance(s);
    });
}
function wsCloseChecked(s) {
    if (s.state == "errored") return Promise.reject(s.error);
    if (s.state == "closed" || s.closeReq)
        return Promise.reject(new TypeError("the stream is closed"));
    return wsClose(s);
}

class WritableStreamDefaultController {
    constructor() { illegal(); }
    get signal() { return this[$].abortCtl.signal; }
    error(e) { wsError(this[$], e); }
}

class WritableStreamDefaultWriter {
    constructor(stream) {
        if (!(stream instanceof WritableStream))
            throw new TypeError("not a WritableStream");
        if (stream.locked) throw new TypeError("the stream is locked");
        const s = stream[$], w = {stream: s, readyResolve: null};
        w.closed = handled(new Promise((resolve, reject) => {
            w.closedResolve = resolve, w.closedReject = reject;
        }));
        w.ready = Promise.resolve();
        this[$] = w, s.writer = this;
        if (s.state == "writable") wsReady(s);
        if (s.state == "closed") w.closedResolve();
        if (s.state == "errored") {
            w.closedReject(s.error);
            w.ready = handled(Promise.reject(s.error));
        }
    }
    get closed() { return this[$].closed; }
    get ready() { return this[$].ready; }
    get desiredSize() {
        const s = this[$].stream;
        if (!s) throw new TypeError("the writer was released");
        return wsDesired(s);
    }
    write(chunk) {
        const s = this[$].stream;
        if (!s) return Promise.reject(new TypeError("the writer was released"));
        return wsWrite(s, chunk);
    }
    close() {
        const s = this[$].stream;
        if (!s) return Promise.reject(new TypeError("the writer was released"));
        return wsCloseChecked(s);
    }
    abort(reason) {
        const s = this[$].stream;
        if (!s) return Promise.reject(new TypeError("the writer was released"));
        return wsAbort(s, reason);
    }
    releaseLock() {
        const w = this[$], s = w.stream;
        if (!s) return;
        const e = new TypeError("the writer was released");
        if (s.state == "writable") w.closedReject(e);
        else w.closed = handled(Promise.reject(e));
        if (w.readyResolve) { w.readyReject(e); w.readyResolve = null; }
        else w.ready = handled(Promise.reject(e));
        s.writer = null, w.stream = null;
    }
}

class WritableStream {
    constructor(sink, strategy) {
        sink ??= {};
        if (typeof sink != "object")
            throw new TypeError("the sink is not an object");
        if (sink.type !== undefined)
            throw new RangeError("invalid stream type");
        const s = this[$] = {
            state: "writable", queue: [], total: 0, writer: null,
            started: false, busy: false, closeReq: null, onidle: null,
            hwm: waterMark(strategy, 1), size: sizer(strategy),
            write: method(sink, "write"), close: method(sink, "close"),
            abort: method(sink, "abort"), abortCtl: new AbortController,
        };
        const start = method(sink, "start");
        s.controller = Object.create(WritableStreamDefaultController.prototype);
        s.controller[$] = s;
        Promise.resolve(start ? start(s.controller) : undefined).then(() => {
            s.started = true;
            wsAdvance(s);
        }, (e) => wsError(s, e));
    }
    get locked() { return !!this[$].writer; }
    abort(reason) {
        if (this.locked)
            return Promise.reject(new TypeError("the stream is locked"));
        return wsAbort(this[$], reason);
    }
    close() {
        if (this.locked)
            return Promise.reject(new TypeError("the stream is locked"));
        return wsCloseChecked(this[$]);
    }
    getWriter() { return new WritableStreamDefaultWriter(this); }
}

// a writable side that feeds a readable side through transform()

class TransformStreamDefaultController {
    constructor() { illegal(); }
    get desiredSize() { return this[$].rc.desiredSize; }
    enqueue(chunk) { this[$].fed = true; this[$].rc.enqueue(chunk); }
    error(e) {
        this[$].rc.error(e);
        wsError(this[$].writable[$], e);
    }
    terminate() {
        try { this[$].rc.close(); } catch(e) { }
        wsError(this[$].writable[$], new TypeError("the stream was terminated"));
    }
}

class TransformStream {
    constructor(transformer, writableStrategy, readableStrategy) {
        const t = transformer ?? {};
        if (t.readableType !== undefined || t.writableType !== undefined)
            throw new RangeError("invalid stream type");
        const start = method(t, "start"), transform = method(t, "transform");
        const flush = method(t, "flush"), cancel = method(t, "cancel");
        const ctl = Object.create(TransformStreamDefaultController.prototype);
        const me = ctl[$] = this[$] = {};
        // a write waits here until the readable side wants a chunk
        let wanted = false, release = null;
        me.readable = new ReadableStream({
            start(c) { me.rc = c; },
            pull() {
                if (release) { release(); release = null; }
                else wanted = true;
            },
            cancel(reason) {
                wsError(me.writable[$], reason);
                if (cancel) return cancel(reason);
            }
        }, {highWaterMark: waterMark(readableStrategy, 0),
        size: readableStrategy?.size});
        const fail = (e) => { me.rc.error(e); throw e; };
        me.writable = new WritableStream({
            start() { if (start) return start(ctl); },
            write(chunk) {
                // If the transform puts nothing out, as when it is gathering
                // its input, the reader still wants a chunk; take the next write.
                const run = () => {
                    me.fed = false;
                    return attempt(() => transform ?
                    transform(chunk, ctl) : ctl.enqueue(chunk)).then(() => {
                        if (!me.fed) wanted = true;
                    }, fail);
                };
                if (wanted || me.rc.desiredSize > 0) { wanted = false; return run(); }
                return new Promise((resolve) => release = resolve).then(run);
            },
            close() {
                return attempt(() => flush && flush(ctl)).then(() => {
                    try { me.rc.close(); } catch(e) { }
                }, fail);
            },
            abort(reason) {
                me.rc.error(reason);
                if (cancel) return cancel(reason);
            }
        }, writableStrategy);
    }
    get readable() { return this[$].readable; }
    get writable() { return this[$].writable; }
}

class TextEncoderStream {
    constructor() {
        const enc = new TextEncoder;
        this[$] = new TransformStream({
            transform(chunk, c) {
                chunk = String(chunk);
                // copy to an array of this window, not the master window
                if (chunk) c.enqueue(Uint8Array.from(enc.encode(chunk)));
            }
        });
    }
    get encoding() { return "utf-8"; }
    get readable() { return this[$].readable; }
    get writable() { return this[$].writable; }
}

// Our TextDecoder is utf-8 only, and has no stream option, so the bytes
// of a character that is split between two chunks are held back here.
class TextDecoderStream {
    constructor(label = "utf-8", options) {
        const dec = new TextDecoder(label, options);
        let held = new Uint8Array(0);
        this.encoding = String(label).toLowerCase().replace(/^utf8$/, "utf-8");
        this.fatal = !!options?.fatal;
        this.ignoreBOM = !!options?.ignoreBOM;
        this[$] = new TransformStream({
            transform(chunk, c) {
                let b = ArrayBuffer.isView(chunk) ?
                new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength) :
                new Uint8Array(chunk);
                if (held.length) {
                    const joined = new Uint8Array(held.length + b.length);
                    joined.set(held), joined.set(b, held.length);
                    b = joined;
                }
                // find the lead byte of an unfinished character at the end
                let keep = 0;
                for (let i = 1; i <= 3 && i <= b.length; ++i) {
                    const x = b[b.length - i];
                    if ((x & 0xc0) == 0x80) continue;
                    const need = x >= 0xf0 ? 4 : x >= 0xe0 ? 3 : x >= 0xc0 ? 2 : 1;
                    if (need > i) keep = i;
                    break;
                }
                held = b.slice(b.length - keep);
                const text = dec.decode(b.subarray(0, b.length - keep));
                if (text) c.enqueue(text);
            },
            flush(c) {
                if (held.length) c.enqueue(dec.decode(held));
            }
        });
    }
    get readable() { return this[$].readable; }
    get writable() { return this[$].writable; }
}

// Compression and its reverse. The chunks are gathered and the work is done
// in one go when the writer closes, by zlib, so the answer is right but it
// arrives at the end. Our data is all in memory anyway.
const zipformats = ["gzip", "deflate", "deflate-raw"];
function zipper(me, format, expand, name) {
    format = "" + format;
    if (!zipformats.includes(format))
        throw new TypeError(`Failed to construct '${name}': Unsupported compression format: '${format}'`);
    const held = [];
    me[$] = new TransformStream({
        transform(chunk) {
            if (ArrayBuffer.isView(chunk))
                held.push(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength).slice());
            else if (chunk instanceof ArrayBuffer) held.push(new Uint8Array(chunk.slice(0)));
            else throw new TypeError("The provided value is not of type '(ArrayBuffer or ArrayBufferView)'");
        },
        flush(c) {
            let n = 0;
            for (const b of held) n += b.length;
            const all = new Uint8Array(n);
            n = 0;
            for (const b of held) all.set(b, n), n += b.length;
            held.length = 0;
            const out = eb$zip(format, all, expand);
            if (!out) throw new TypeError(expand ? "The compressed data was not valid." : "compression failed");
            if (out.byteLength) c.enqueue(new Uint8Array(out));
        }
    });
}
class CompressionStream {
    constructor(format) {
        if (!arguments.length) throw new TypeError("Failed to construct 'CompressionStream': 1 argument required, but only 0 present.");
        zipper(this, format, false, "CompressionStream");
    }
    get readable() { return this[$].readable; }
    get writable() { return this[$].writable; }
}
class DecompressionStream {
    constructor(format) {
        if (!arguments.length) throw new TypeError("Failed to construct 'DecompressionStream': 1 argument required, but only 0 present.");
        zipper(this, format, true, "DecompressionStream");
    }
    get readable() { return this[$].readable; }
    get writable() { return this[$].writable; }
}

for (const c of [ReadableStream, WritableStream, TransformStream,
ReadableStreamDefaultReader, ReadableStreamBYOBReader,
ReadableStreamDefaultController, ReadableByteStreamController,
WritableStreamDefaultWriter, WritableStreamDefaultController,
TransformStreamDefaultController,
ByteLengthQueuingStrategy, CountQueuingStrategy,
TextEncoderStream, TextDecoderStream,
CompressionStream, DecompressionStream])
    swc(c);
})();
swp("mp$registry", []); // MessagePort registry

/*********************************************************************
Web workers.
A worker runs a script apart from the page, and talks to it by messages.
No second thread and no second js context stands behind this Worker.
The script runs in the context of the window that created it, inside a
function, with a WorkerGlobalScope object in front of the window.
The script finds self, postMessage, onmessage and so on in that object,
and it finds window and document undefined, as a real worker does.
Messages travel through the queues that MessagePort uses, see shared.js,
so my_ExecutePendingMessagePorts() delivers them from the timer loop.

This is not a security boundary. The script has every right of its page.
Hiding window and document only answers the question "am I a worker";
Function("return this")() still returns the window. A browser gives a
worker from a data: url an origin of its own, and some sites confine
foreign code in a worker. Neither holds here.

Know the other limits before you rely on this.
The script blocks the page while it runs.
It shares the built-in objects, such as Array.prototype, with the page.
An assignment to a bare name lands on window, not on self, unless the
script declares the name or self holds it. This includes the forwarded
globals: URL = f replaces the URL of the page, self.URL = f only that of
the worker.
A top level var or function stays local to its script: importScripts()
only shares what the imported script assigns to self.
An exception in a handler of the worker goes to the debug log; the page
gets an error event only when the script fails to load or to start.
A worker that ends stops its timers, its messages and the replies to its
requests, and it ends the ports and the workers that its script created.
A request that is under way still completes its transfer; only the reply
is dropped.
Module workers are not supported.

Wrap all of this in a function. Only Worker becomes a property of window;
a page cannot see or replace the helpers.
*********************************************************************/

(function() {

    // The xhr class of the window, as edbrowse defines it. Take it now:
    // a page may replace the global later.
    const PageXHR = XMLHttpRequest;

    // Make o an endpoint of a message queue, as a MessagePort is.
    // Register it, so that the timer loop finds its pending messages.
    function workerEndpoint(o, nodeName)
    {
        odp(o, "onmessage$$queue", {value: []});
        ++workerEndpoint.seqno;
        odp(o, "eb$ctx", {value: eb$ctx + 'w' + workerEndpoint.seqno});
        odp(o, "eb$pause", {value: false, writable: true});
        // The debug output prints this name, and so does uptrace.
        odp(o, "nodeName", {value: nodeName});
        // The scope of a worker has a method of its own for this.
        if (!o.onmessage$$running)
            odp(o, "onmessage$$running", {value: mw$.onmessage$$running});
        mp$registry.push(o);
    }
    workerEndpoint.seqno = 0;

    // Queue a message for an endpoint. Clone it now, not at delivery:
    // the sender may change the object in the meantime.
    // A message has no origin and no source, unlike window.postMessage().
    function workerPost(to, message, transfer)
    {
        // Drop the message if the receiver has stopped.
        if (to.eb$pause) return;
        // The second argument is a list of objects or {transfer: list}.
        if (transfer && !Array.isArray(transfer)) transfer = transfer.transfer;
        const data = structuredClone(message, transfer ? {transfer} : undefined);
        to.onmessage$$queue.push({data, origin: "", source: null, ports: []});
    }

    // Stop an endpoint: it accepts no message any more, and the messages
    // that are still queued for it are gone.
    function workerStop(o)
    {
        o.eb$pause = true;
        o.onmessage$$queue.length = 0;
    }

    // Take a list of endpoints out of the registry. Do it from a timer:
    // the caller may run while the timer loop steps through the registry.
    function workerForget(gone)
    {
        setTimeout(() => {
            for (const o of gone) {
                const i = mp$registry.indexOf(o);
                if (i >= 0) mp$registry.splice(i, 1);
            }
        }, 0);
    }

    // Resolve the url of a script. A data: url carries its script.
    function workerURL(url, base)
    {
        url = String(url);
        return url.match(/^data:/i) ? url : resolveURL(base, url);
    }

    // Insist that a url has the origin of this document, as the standard
    // does for the script of a worker. Compare with location, not with the
    // base url: a base tag can point anywhere.
    function workerSameOrigin(href)
    {
        const u = new URL(href);
        if (u.protocol != location.protocol || u.host != location.host)
            throw new DOMException(`worker script ${href} is not same origin`,
                "SecurityError");
    }

    // Fetch the text of a worker script.
    // URL.createObjectURL() turns a blob into a data: url, so this covers
    // blobs too. Fetch anything else synchronously; no caller is in a hurry,
    // the script starts from a timer.
    // With sameOrigin set, refuse a script that a redirect took elsewhere.
    function workerSource(href, sameOrigin)
    {
        const m = href.match(/^data:([^,]*),(.*)$/s);
        if (m) {
            const text = decodeURIComponent(m[2]);
            if (!m[1].match(/;base64$/i)) return text;
            return new TextDecoder().decode(Uint8Array.fromBase64(text));
        }
        const xhr = new XMLHttpRequest;
        xhr.open("GET", href, false);
        xhr.send();
        if (xhr.status != 200)
            throw new Error(
                `cannot load worker script ${href}, http status ${xhr.status}`);
        if (sameOrigin) workerSameOrigin(xhr.responseURL);
        return xhr.responseText;
    }

    // Run a script with the worker scope in front of the window.
    // Compile the text as the body of a function, inside a with statement.
    // Do not eval it there instead: quickjs then calls postMessage() and
    // its like without this. A function built from text also keeps the
    // local names of this file away from the script.
    // Give the script an inner function of its own. Its "use strict", if
    // any, then opens that function, and the parser honors it. Never scan
    // the text for the directive here: a pattern for leading comments
    // takes exponential time on a line of slashes.
    function workerRun(scope, src)
    {
        new Function("self$",
            `with (self$) { (function() { ${src}\n}).call(self$); }`
        ).call(scope, scope);
    }

    // The global object of a worker, as far as the script can tell.
    class WorkerGlobalScope extends EventTarget
    {
        #worker; // the Worker object of the page
        #href; // url of the script
        #base; // base for the urls that the script names
        // A worker ends in two steps, see close().
        #closing = false; // no task of the script starts any more
        #sealed = false; // no message leaves any more
        // Ids of the timers that the script has set; null once they are
        // cleared for good.
        #timers = new Set;
        #XHR; // the xhr class of this worker, see the constructor
        // What the script has created and what ends with the worker.
        #ports = []; // both ports of each MessageChannel
        #children = []; // Worker objects

        constructor(worker, href, base, name)
        {
            super();
            this.#worker = worker;
            this.#href = href;
            this.#base = base;
            this.self = this.globalThis = this;
            this.name = name;
            this.location = new URL(href);
            // Create the handlers here. An assignment to the bare name
            // onmessage only reaches this object if the property exists.
            this.onmessage = this.onmessageerror = this.onerror = null;
            workerEndpoint(this, "WORKERSCOPE");
            // Give the worker an xhr class of its own. The reply to a
            // request is a task of the worker: once the worker is closing,
            // drop the reply and run no handler, as a browser does.
            // A synchronous request is different. Its reply arrives
            // inside send(), within the task that runs, so it still
            // works after close(). importScripts() relies on that.
            // Define the class before forward() looks at this object:
            // forward() leaves the names alone that the worker has itself.
            const scope = this;
            this.#XHR = this.XMLHttpRequest =
                class XMLHttpRequest extends PageXHR {
                    parseResponse()
                    {
                        if (this.async && scope.#closing) return;
                        super.parseResponse();
                    }
                };
            // A message for a port of the worker is a task of the worker
            // as well, and so is a message from a worker that it created.
            // Give the worker classes of its own for both. They record
            // their objects, and eb$stop() ends these with the worker.
            // The worker keeps every port that it creates: a message of
            // a worker does not transfer one.
            this.MessageChannel =
                class MessageChannel extends mw$.MessageChannel {
                    constructor()
                    {
                        super();
                        scope.#ports.push(this.port1, this.port2);
                        // A worker that is closing gets dead ports.
                        if (scope.#closing) scope.#stopOwned();
                    }
                };
            const PageWorker = Worker;
            this.Worker = class Worker extends PageWorker {
                constructor(...args)
                {
                    // The script names urls relative to its own base,
                    // not to the base of the page.
                    if (args.length)
                        args[0] = workerURL(args[0], scope.#base);
                    super(...args);
                    scope.#children.push(this);
                    // A worker that is closing starts no other worker.
                    if (scope.#closing) scope.#stopOwned();
                }
            };
            WorkerGlobalScope.forward(this);
            // See forward(). Each worker has its own list, on top of the
            // shared one, so that it can override a name for itself.
            odp(this, Symbol.unscopables,
                {value: Object.create(WorkerGlobalScope.prototype.eb$direct)});
            // Bind the methods to this object. Code that the script runs
            // through eval calls them as plain functions, without this.
            for (const k of ["postMessage", "close", "importScripts",
                "fetch",
                "setTimeout", "setInterval", "clearTimeout", "clearInterval",
                "addEventListener", "removeEventListener", "dispatchEvent"])
                odp(this, k, {value: this[k].bind(this), writable: true,
                    configurable: true});
        }

        postMessage(message, transfer)
        {
            if (this.#sealed) return;
            workerPost(this.#worker, message, transfer);
        }

        // End this worker from inside, as the standard describes it.
        // No further task starts: no message comes in and no timer fires.
        // The task that runs goes on to its end, and so do the promise
        // reactions that it leaves behind. What they post still reaches
        // the page. Chrome and Firefox do the same.
        close() { this.eb$stop(false); }

        // Stop the tasks of this worker. With seal set, also stop its
        // messages to the page at once; terminate() asks for that.
        eb$stop(seal)
        {
            this.#closing = true;
            if (seal) this.#sealed = true;
            workerStop(this);
            this.#stopOwned();
        }

        // End the ports and the workers that the script has created.
        // Disentangle the ports: postMessage() on one of them then does
        // nothing. Terminate the workers; each of them does the same to
        // its own.
        // A browser ends them a moment later, when this worker has run
        // its last promise reaction. edbrowse notices that moment up to
        // 350 ms late, see onmessage$$running(). A child would run its
        // timers and requests during that time, which no browser allows.
        #stopOwned()
        {
            for (const port of this.#ports) {
                workerStop(port);
                port.otherPort = null;
            }
            if (this.#ports.length) workerForget(this.#ports);
            // A new array: the timer of workerForget() reads the old one.
            this.#ports = [];
            for (const child of this.#children) child.terminate();
            this.#children = [];
        }

        // The timer loop calls this to deliver the messages that wait.
        // It does so only in a round where it found no pending job to run,
        // see runTimer() in html.c. So the first call after close() proves
        // that the last task of the worker and its promise reactions are
        // through. Finish the worker then: let nothing out any more, clear
        // its timers and take it out of the registry.
        // Never clear the timers inside close(). The script may call
        // close() from a timer, while html.c steps through its list of
        // timers, and clearing a timer frees its entry in that list.
        onmessage$$running()
        {
            if (!this.#closing) return mw$.onmessage$$running.call(this);
            if (!this.#timers) return false;
            this.#sealed = true;
            for (const id of this.#timers) clearTimeout(id);
            this.#timers = null;
            workerForget([this]);
            return false;
        }

        // fetch() with the xhr class of this worker. Its promise never
        // settles once the worker has ended, as in a browser.
        fetch(input, init) { return eb$fetch(this.#XHR, input, init); }

        importScripts(...urls)
        {
            for (const u of urls)
                workerRun(this, workerSource(workerURL(u, this.#base), false));
        }

        // Set a timer for the script, a single shot or an interval.
        // Do not pass the handler on to the timer of the window as it is.
        // The standard calls it with the worker as this, and runs a
        // handler that is a string as a script of the worker.
        // The timers of a worker end with it; in a browser they die with
        // its thread. So wrap the handler, and run it only while the
        // worker lives. Record the id, to clear the timer when the worker
        // has ended.
        #timer(repeat, handler, ms, args)
        {
            // A worker that ends sets no timer. Still return an id that
            // belongs to no other timer, as Firefox does.
            if (this.#closing) {
                const unused = setTimeout(eb$voidfunction, 0);
                clearTimeout(unused);
                return unused;
            }
            const f = typeof handler == "function" ? handler :
                () => workerRun(this, String(handler));
            const id = (repeat ? setInterval : setTimeout)(() => {
                if (this.#closing) return;
                if (!repeat) this.#timers.delete(id);
                f.apply(this, args);
            }, ms);
            this.#timers.add(id);
            return id;
        }

        setTimeout(handler, ms, ...args)
        {
            return this.#timer(false, handler, ms, args);
        }

        setInterval(handler, ms, ...args)
        {
            return this.#timer(true, handler, ms, args);
        }

        // One list holds timeouts and intervals, so one function clears
        // both. The two methods do not call each other: a script may
        // replace either of them.
        #clear(id)
        {
            this.#timers?.delete(id);
            clearTimeout(id);
        }

        clearTimeout(id) { this.#clear(id); }
        clearInterval(id) { this.#clear(id); }

        // Load and run the script. Report a failure to the page as an error
        // event on the Worker object; nobody else could notice it.
        eb$start()
        {
            if (this.#closing) return; // terminated before it started
            try {
                workerRun(this, workerSource(this.#href, true));
            } catch(e) {
                alert3(`worker ${this.#href.substr(0, 60)} failed: ${e}`);
                const ev = new Event("error");
                ev.message = String(e && e.message || e);
                ev.filename = this.#href;
                ev.bubbles = ev.cancelable = false;
                this.#worker.dispatchEvent(ev);
            }
        }

        // Let self.setTimeout, self.crypto, self.fetch and all the rest
        // reach the window, but hide what a worker does not have: a script
        // tells a worker from a page by typeof window or typeof document.
        // Do this once per window, at its first worker; most pages have none.
        //
        // Mind the speed of the script. Every bare name in it, such as Math,
        // asks this object first. A getter here would more than double the
        // time of a loop that calls Math.imul(). So list the forwarded names
        // in Symbol.unscopables: the with statement then skips this object
        // and takes them from the window directly. Only self.Math pays for
        // the getter. The hidden names stay out of that list.
        // The price: a bare assignment to such a name reaches the window.
        //
        // Never forward a name that the worker has itself, such as self,
        // location or onmessage. On that list, the bare name self would
        // mean the window of the page. The first worker is the sample for
        // those names; every worker has the same.
        static forward(sample)
        {
            const tp = this.prototype;
            if (tp.eb$direct) return;
            const hidden = new Set(["window", "document", "parent", "top",
                "frames", "opener", "frameElement", "history",
                "localStorage", "sessionStorage"]);
            const direct = Object.create(null);
            const names = new Set(hidden);
            for (const k of Object.getOwnPropertyNames(window)) names.add(k);
            for (const k of names) {
                if (k in sample) continue;
                // Not the handlers of the page, nor its lists of listeners:
                // the worker would answer to the messages of the window.
                if (k.match(/^on/)) continue;
                const hide = hidden.has(k);
                if (!hide) direct[k] = true;
                odp(tp, k, {
                    get() { return hide ? undefined : window[k]; },
                    // An assignment through self stays in the worker, and
                    // from then on the bare name means the new value.
                    // self.window = self is a common line in worker scripts.
                    set(v) {
                        odp(this, k, {value: v, writable: true,
                            enumerable: true, configurable: true});
                        const mine = this[Symbol.unscopables];
                        if (mine) mine[k] = false;
                    },
                    configurable: true
                });
            }
            odp(tp, "eb$direct", {value: direct});
        }
    }

    class Worker extends EventTarget
    {
        #scope;

        constructor(url, options)
        {
            super();
            if (!arguments.length)
                throw new TypeError("Worker needs the url of a script");
            if (options && options.type == "module")
                throw new DOMException("module workers are not supported",
                    "NotSupportedError");
            const href = workerURL(url, eb$base);
            if (!href.match(/^data:/i)) workerSameOrigin(href);
            this.onmessage = this.onmessageerror = this.onerror = null;
            workerEndpoint(this, "WORKER");
            // A script from a data: url has no location to resolve against;
            // the urls that it names are relative to the page.
            this.#scope = new WorkerGlobalScope(this, href,
                href.match(/^data:/i) ? eb$base : href,
                options && options.name || "");
            // Start the script later, as a browser does. The page can still
            // attach its handlers; they see every message and a load error.
            setTimeout(() => this.#scope.eb$start(), 0);
        }

        postMessage(message, transfer)
        {
            workerPost(this.#scope, message, transfer);
        }

        // End the worker from outside: stop both directions at once.
        // This also drops what the worker has posted and the page has not
        // handled yet, as the standard says.
        terminate()
        {
            this.#scope.eb$stop(true);
            workerStop(this);
            workerForget([this]);
        }
    }
    swdc(Worker);

})();

swp("trustedTypes", function(){})
trustedTypes.createPolicy = function(pn,po){
var x = {policyName: pn};
for (var i in po) { x[i] = po[i]}
return x;
}
;(function() {
// Abort the signal s, once, and tell those who are listening.
function eb$signalAbort(s, reason)
{
    if(s.aborted) return;
    if(reason === undefined)
        reason = new DOMException("signal is aborted without reason", "AbortError");
    odp(s, "aborted", {value: true, enumerable: true, configurable: true});
    odp(s, "reason", {value: reason, enumerable: true, configurable: true});
    s.dispatchEvent(new Event("abort", {bubbles: false, cancelable: false}));
}

class AbortSignal extends EventTarget
{
    constructor()
    {
        super();
        odp(this, "aborted", {value: false, enumerable: true, configurable: true});
        odp(this, "reason", {value: undefined, enumerable: true, configurable: true});
        this.onabort = null;
    }
    throwIfAborted() { if(this.aborted) throw this.reason; }
    static abort(reason)
    {
        const s = new AbortSignal;
        eb$signalAbort(s, reason);
        return s;
    }
    static timeout(ms)
    {
        const s = new AbortSignal;
        setTimeout(() => eb$signalAbort(s,
            new DOMException("signal timed out", "TimeoutError")), ms);
        return s;
    }
    // aborted when any of these signals is aborted
    static any(list)
    {
        const s = new AbortSignal;
        for(const x of list) {
            if(x.aborted) { eb$signalAbort(s, x.reason); break; }
            x.addEventListener("abort", () => eb$signalAbort(s, x.reason));
        }
        return s;
    }
}
swdc(AbortSignal);

class AbortController
{
    constructor() { odp(this, "signal", {value: new AbortSignal, enumerable: true}); }
    abort(reason) { eb$signalAbort(this.signal, reason); }
}
swdc(AbortController);
})();

swpc("IntersectionObserverEntry", function(){})
swpc("IntersectionObserver", function(callback, o){
this.callback = callback, this.root = null;
var h = 1.0;
if(typeof o == "object") {
if(o.root) this.root = o.root;
if(o.threshold) h = o.threshold;
}
var alertstring = "intersecting " + (this.root ? this.root : "viewport");
if(typeof h == "number") alertstring += " with threshold " + h;
else if(Array.isArray(h)) {
alertstring += " with threshold [";
for(var i = 0; i < h.length; ++i) {
var n = h[i];
if(i) alertstring += ',';
if(typeof n == "number") alertstring += n;
}
alertstring += ']';
}
alert3(alertstring);
})
/*********************************************************************
This is just trying to get something off the ground.
Assume our target is always visible.
I don't even know what visible means in edbrowse.
You have printed, or asked for, a line in the target area?
And what percentage of that target area is visible,
just because you printed a line therein?
This stuff is so visual it's almost impossible to simulate with any fidelity.
So for a start, everything is visible, and that might cause the
website to load anything you might ever look at or scroll down to,
making edbrowse even slower than it already is. But it's a start.
*********************************************************************/
IntersectionObserver.prototype.observe = function(t) {
var alertstring = "intersect with " + t;
if(t.eb$seqno) alertstring += "." + t.eb$seqno;
alert3(alertstring);
var e = new IntersectionObserverEntry;
e.target = t;
e.isIntersecting = true; // target is visible
e.intersectionRatio = 1.0; // the whole target is visible
// bounding rectangle is just the whole damn screen,
// hope nobody ever looks at it or expects it to be real.
e.boundingClientRect = this.root ? this.root.getBoundingClientRect() : document.getBoundingClientRect();
// I don't even know what these are!
e.rootBounds = e.intersectionRect = e.boundingClientRect;
// I guess we're ready to roll
// Pass the observer as well; a callback often calls observer.unobserve().
queueMicrotask(() => this.callback([e], this));
// in edbrowse the target remains visible forever, callback will never be called again.
// We don't have to remember target or the conditions of intersection etc.
}
IntersectionObserver.prototype.disconnect = eb$voidfunction
IntersectionObserver.prototype.unobserve = eb$voidfunction
IntersectionObserver.prototype.takeRecords = () => [];

// more visual stuff. But nothing resizes in edbrowse, ever,
// so this should be easy to stub out.
swp("ResizeObserver", function(){})
ResizeObserver.prototype.disconnect = eb$voidfunction;
ResizeObserver.prototype.observe = eb$voidfunction;
ResizeObserver.prototype.unobserve = eb$voidfunction;

// Fallback stuff now implemented in quickjs-ng
// quickjs-ng has built-in (and alterable) DOMException these days
if (!window.DOMException) {
    alert3("Using fallback for DOMException");
    /* Apparently people want to muck with DOMException so can't be shared as
    otherwise we end up with read-only prototype chain issues */
    window.DOMException = function(message, name) {
        this.message = message
        this.name = name
        var error = Error(message)
        this.stack = error.stack
    }
    window.DOMException.prototype = Object.create(Error.prototype)
    window.DOMException.prototype.constructor = DOMException
}

// don't need these any more

for (const k of [
    "swgs", "swp", "swpv", "swpvc", "swpc", "swpp", "scts", "sfts", "swc", "sdp",
    "sdpc", "swdc", "swde"
]) delete window[k];

/* Remember the reserved classes, objects, functions, etc in window,
so we don't overwrite them with <div id=HTMLElement>.
This approach also brings in our names, like eb$ctx, and mw$,
but that's probably a good thing.
natok() generates an array, which is ok, we could do array.includes(),
but a hash is more efficient.
natok(window) doesn't find onload etc, because they are on Window.prototype.
We don't want to displace <div id=onload> so fold in the standard events. */
odp(window, "reserved$words", {value: {}});
natok(window).forEach(k=>reserved$words[k] = true);
standard_events.forEach(k=>reserved$words[k] = true);
reserved$words["onhashchange"] = true;

