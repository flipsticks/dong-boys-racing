"use strict";

const { contextBridge, ipcRenderer } = require("electron");

function normalizePortArg(portOrOpts) {
  if (typeof portOrOpts === "number" && Number.isFinite(portOrOpts)) {
    return Math.trunc(portOrOpts);
  }
  if (
    portOrOpts &&
    typeof portOrOpts === "object" &&
    typeof portOrOpts.port === "number" &&
    Number.isFinite(portOrOpts.port)
  ) {
    return Math.trunc(portOrOpts.port);
  }
  return undefined;
}

const dbrDesktop = Object.freeze({
  isDesktop: true,
  platform: process.platform,

  startHost(port) {
    return ipcRenderer.invoke("dbr:host-start", normalizePortArg(port));
  },

  stopHost() {
    return ipcRenderer.invoke("dbr:host-stop");
  },

  getHostStatus() {
    return ipcRenderer.invoke("dbr:host-status");
  },

  // Aliases matching `DesktopBridge` in `client/src/net/session.ts`
  startHostServer(opts) {
    return ipcRenderer.invoke("dbr:host-start", normalizePortArg(opts));
  },

  async stopHostServer() {
    await ipcRenderer.invoke("dbr:host-stop");
  },

  openExternal(targetUrl) {
    return ipcRenderer.invoke("dbr:open-external", String(targetUrl ?? ""));
  },
});

contextBridge.exposeInMainWorld("dbrDesktop", dbrDesktop);
