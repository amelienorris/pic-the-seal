// Lets Node resolve the browser's bare "three" import (the page uses an import map).
import { register } from "node:module";
register("./three-resolve.mjs", import.meta.url);
