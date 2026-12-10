// A standalone browser script keeps Next's chunks and dev endpoints out of the opaque document.
export const frameScript = `
const root = document.getElementById("editor");
const { version, preset, release, error, sample } = JSON.parse(document.getElementById("release").textContent);

function post(status, message) {
  if (window.parent !== window) {
    window.parent.postMessage({ source: "me-release-sandbox", version, preset, status, message }, location.origin);
  }
}

function reportError(error) {
  const message = error instanceof Error && error.message ? error.message : "The editor could not start.";
  const alert = document.createElement("p");
  alert.setAttribute("role", "alert");
  alert.textContent = message;
  root.replaceChildren(alert);
  post("error", message);
}

function installEphemeralStorage() {
  for (const property of ["localStorage", "sessionStorage"]) {
    const values = new Map();
    Object.defineProperty(window, property, { value: {
      get length() { return values.size; },
      clear: () => values.clear(),
      getItem: (key) => values.get(String(key)) ?? null,
      key: (index) => Array.from(values.keys())[index] ?? null,
      removeItem: (key) => { values.delete(String(key)); },
      setItem: (key, value) => { values.set(String(key), String(value)); },
    } });
  }
}

function loadAsset(element, asset) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail("The editor asset timed out."), 30_000);
    function fail(message) {
      clearTimeout(timer);
      element.remove();
      reject(new Error(message));
    }
    element.integrity = asset.integrity;
    element.crossOrigin = "anonymous";
    element.onload = () => { clearTimeout(timer); resolve(); };
    element.onerror = () => fail("An editor asset could not load or failed its integrity check.");
    document.head.append(element);
  });
}

async function start() {
  post("loading");
  if (window.origin !== "null") throw new Error("The editor sandbox is missing origin isolation.");
  if (error) throw new Error(error);

  installEphemeralStorage();
  const script = document.createElement("script");
  script.src = release.script.url;
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = release.stylesheet.url;
  await Promise.all([loadAsset(script, release.script), loadAsset(stylesheet, release.stylesheet)]);

  const api = window.ManifestEditor;
  if (api?.runtimeApiVersion !== 2 || api.buildId !== release.buildId || api.version !== version) {
    throw new Error("The published script did not register the expected runtime API and build.");
  }

  const runtime = await api.automaticRuntime();
  if (runtime.runtimeApiVersion !== 2) throw new Error("The published editor exports are incompatible with runtime API 2.");
  const { React, ReactDOMClient, shell, vault: { VaultProvider } } = runtime;
  const { AppProvider, ShellProvider, PluginProvider, Layout, mapApp } = shell;
  const h = React.createElement;
  const definition = preset === "collection" ? runtime.collectionPreset.collectionPreset
    : preset === "exhibition" ? runtime.exhibitionPreset.exhibitionEditorPreset
    : mapApp(runtime.manifestPreset);

  function Editor({ vault, resource }) {
    React.useEffect(() => { post("ready"); }, []);
    return h(PluginProvider, { plugins: runtime.manifestPreset.plugins },
      h(AppProvider, { appId: definition.metadata.id, definition, instanceId: resource.id },
        h(VaultProvider, { vault },
          h(ShellProvider, { resource }, h(Layout, { hideHeader: true })))));
  }

  const reactRoot = ReactDOMClient.createRoot(root, { onUncaughtError: reportError });
  let shown = 0;
  function show(data) {
    const id = data.id || data["@id"];
    const type = data.type || String(data["@type"]).replace("sc:", "");
    const vault = new runtime.Vault();
    if (type === "Collection") vault.loadCollectionSync(id, data);
    else vault.loadManifestSync(id, data);
    // A new key remounts the whole editor around the new vault.
    reactRoot.render(h(Editor, { key: ++shown, vault, resource: { id, type } }));
  }

  // The operator's own resource replaces the sample.
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || event.data?.source !== "me-release-admin") return;
    try { show(event.data.resource); } catch (error) { reportError(error); }
  });
  show(sample);
}

start().catch(reportError);
`;
