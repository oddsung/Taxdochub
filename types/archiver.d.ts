// archiver v8 switched to ESM and added named class exports (ZipArchive,
// TarArchive, JsonArchive). @types/archiver still describes the v7
// default-function + namespace shape and is missing these classes.
//
// Runtime source: node_modules/archiver/index.js
//   export class ZipArchive extends Archiver { constructor(options) { ... } }
//
// Declaration merging: the class supplies the constructor, the same-name
// interface mixes in the Archiver stream surface (on/append/file/finalize…)
// since @types/archiver declares Archiver as an interface, not a class.

import type { Archiver, ArchiverOptions } from "archiver";

declare module "archiver" {
  export class ZipArchive {
    constructor(options?: ArchiverOptions);
  }
  export interface ZipArchive extends Archiver {}

  export class TarArchive {
    constructor(options?: ArchiverOptions);
  }
  export interface TarArchive extends Archiver {}

  export class JsonArchive {
    constructor(options?: ArchiverOptions);
  }
  export interface JsonArchive extends Archiver {}
}
