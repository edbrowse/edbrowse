// The same bare name means something else here, because of the scope.
import {which} from "bare";
import {b} from "../b.js";
import {top} from "/modules/top.js";
export default "d";
export const scoped = which;
export const up = b;
export const fromRoot = top;
export const meta = import.meta.url;
