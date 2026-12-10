/**
 * Shared global TypeScript declarations for JSDoc type checking (`tsc --noEmit`).
 * Zero runtime impact: this file is only read by TypeScript / IDE language servers.
 */

/**
 * @typedef {Object} IpcResult
 * @property {boolean} ok
 * @property {string} [error]
 * @property {string} [path]
 * @property {*} [data]
 */

/**
 * @typedef {Object} SaveFileRequest
 * @property {string} [target]
 * @property {string} [filename]
 * @property {string} [subdir]
 * @property {string} [folder]
 * @property {string} [content]
 * @property {"utf8"|"base64"} [encoding]
 */

/**
 * @typedef {Object} Student
 * @property {string} id
 * @property {string} [name]
 * @property {string} [firstName]
 * @property {string} [lastName]
 * @property {string} [notes]
 * @property {boolean} [sen]
 */

/**
 * @typedef {Object} ClassGroup
 * @property {string} id
 * @property {string} name
 * @property {Student[]} students
 * @property {string} [color]
 */

/**
 * @typedef {Object} ElectronApi
 * @property {boolean} isElectron
 * @property {(request: SaveFileRequest) => Promise<IpcResult>} saveFile
 * @property {(request: { files: SaveFileRequest[] }) => Promise<IpcResult>} saveFiles
 * @property {(request: { target: string, relativePath: string }) => Promise<IpcResult>} resolvePath
 * @property {(request: any) => Promise<IpcResult>} [openHtml]
 * @property {(request: any) => Promise<IpcResult>} [loadPage]
 * @property {(data: any) => Promise<IpcResult>} [reportRendererError]
 * @property {() => Promise<any>} [getSessionState]
 * @property {(context: any) => Promise<IpcResult>} [updateSessionContext]
 * @property {Record<string, any>} [key]
 */

declare var CLASS_MANAGEMENT_CONFIG: Record<string, any> | undefined;

interface Window {
  electronApi?: ElectronApi;
  Desktop?: Record<string, any>;
  DomSync?: Record<string, any>;
  StateStore?: Record<string, any>;
  CLASS_GROUPS?: ClassGroup[];
  PLANNER_CONFIG?: Record<string, any>;
  APP_CONFIG?: Record<string, any>;
  CMT_EXPORT_CONFIG?: Record<string, any>;
  CMT_APP_SETTINGS?: Record<string, any>;
  CLASS_MANAGEMENT_CONFIG?: Record<string, any>;
  i18n?: {
    t: (key: string, params?: Record<string, string | number>) => string;
    lang?: string;
    setLanguage?: (lang: string) => Promise<void> | void;
  };
  saveText?: (target: string, filename: string, content: string, subdir?: string | null) => Promise<any>;
  saveJson?: (target: string, filename: string, data: any) => Promise<any>;
  saveBlob?: (target: string, filename: string, blob: Blob, subdir?: string | null) => Promise<any>;
  readText?: (target: string, filename: string) => Promise<string | null>;
  sendToDocumentEditor?: (payload: any) => Promise<any> | void;
  getAppTeacherName?: () => string;
  getPdfExportSettings?: () => Record<string, any>;
  showToast?: (message: string, isError?: boolean) => void;
  showConfirm?: (message: string) => Promise<boolean>;
  showPrompt?: (message: string, defaultVal?: string) => Promise<string | null>;
  showDataChangedBanner?: (details?: any) => void;
}
