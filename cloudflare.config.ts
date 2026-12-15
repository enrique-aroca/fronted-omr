export default {
  worker: {
    name: "omr-frontend",
    entrypoint: "./worker/index.js",
    compatibilityDate: "2026-12-09",
    workersDev: true,
    previewUrls: true,
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
};
