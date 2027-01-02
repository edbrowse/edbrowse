// reached by a bare name, through the import map
import {b} from "./b.js";
export const a = "a";
export const viaRel = b;
export const meta = import.meta.url;
