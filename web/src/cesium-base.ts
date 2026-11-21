// Must run before CesiumJS is first imported: it tells Cesium where its workers and assets are served
// (copied to public/cesium by scripts/copy-cesium.mjs). Nothing is loaded from Cesium ion.
declare const CESIUM_BASE_URL: string;

(window as unknown as { CESIUM_BASE_URL: string }).CESIUM_BASE_URL = new URL(CESIUM_BASE_URL, document.baseURI).toString();
