// 1. List projects
// 2. Get project by ID

import { createThumbnailHelper, Vault } from "@iiif/helpers";
import type { InternationalString } from "@iiif/presentation-3";
import type { Config } from "@manifest-editor/shell";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createStore, del, delMany, get, keys, set } from "idb-keyval";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { queryClient } from "../site/Provider";

// Local IDs must not download the editor shell before navigation can begin.
function randomId() {
  return crypto.randomUUID();
}

const localStore =
  typeof window !== "undefined"
    ? createStore("manifest-editor-projects-v2", "manifest-editor-project-store")
    : undefined;

const globalPluginConfigStore =
  typeof window !== "undefined"
    ? createStore("manifest-editor-global-plugin-config-v1", "manifest-editor-global-plugin-config-store")
    : undefined;

const globalPluginConfigKey = "global-plugin-config";

export interface LocalBrowserProjectSnippet {
  id: string;
  resource: {
    id: string;
    type: string;
    label: InternationalString;
    thumbnail: string;
    preset?: string;
  };
  extraData: any;
  updated: number;
}

export interface LocalBrowserProject {
  id: string;
  resource: {
    id: string;
    type: string;
    label: InternationalString;
    thumbnail: string;
    preset?: string;
  };
  source: { id: string; type: string };
  vaultData: any;
  extraData: { config?: Config } & { [key: string]: any };
  created: number;
  updated: number;
  isOpen: boolean;
  etag: string | null;
}

export async function listBrowserProjects(): Promise<LocalBrowserProjectSnippet[]> {
  if (!localStore) {
    return [];
  }
  const projectIds = await keys(localStore);
  const projects: LocalBrowserProjectSnippet[] = [];
  for (const projectId of projectIds) {
    const project = await get<LocalBrowserProject>(projectId, localStore);
    if (project) {
      projects.push({
        id: projectId as string,
        resource: project.resource,
        extraData: project.extraData,
        updated: project.updated,
      });
    }
  }
  return projects.sort((a, b) => b.updated - a.updated);
}

export async function internal_getBrowserProjectById(projectId: string): Promise<LocalBrowserProject | null> {
  const project = await get<LocalBrowserProject>(projectId, localStore);
  if (!project) return null;

  // The IIIF serializer reads source.id for fragment targets. A valid string
  // source otherwise exports as "undefined#xywh=…". Normalize only references
  // to canvases in this project, on the copy read from IndexedDB.
  const entities = project.vaultData?.entities;
  for (const { target } of Object.values<{ target?: any }>(entities?.Annotation ?? {})) {
    if (
      target?.type === "SpecificResource" &&
      target.selector?.type === "FragmentSelector" &&
      typeof target.source === "string" &&
      entities.Canvas?.[target.source]?.id === target.source
    ) {
      target.source = { id: target.source, type: "Canvas" };
    }
  }
  return project;
}

export async function openBrowserProject(
  id: string
): Promise<{ project: LocalBrowserProject; wasAlreadyOpen: boolean }> {
  const current = await internal_getBrowserProjectById(id);
  if (!current) throw new Error("Project not found");
  const project = { ...current, isOpen: true };
  await set(id, project, localStore);
  return {
    project,
    wasAlreadyOpen: current.isOpen,
  };
}

export async function closeBrowserProject(id: string): Promise<LocalBrowserProject> {
  const current = await get<LocalBrowserProject>(id, localStore);
  if (!current) throw new Error("Project not found");
  const project = { ...current, isOpen: false };
  await set(id, project, localStore);
  return current;
}

export async function createBrowserProject(
  id: string,
  resource: LocalBrowserProject["resource"],
  source: LocalBrowserProject["source"],
  vaultData: LocalBrowserProject["vaultData"],
  extraData: LocalBrowserProject["extraData"]
): Promise<LocalBrowserProject> {
  const project: LocalBrowserProject = {
    id,
    resource,
    source,
    vaultData,
    extraData,
    created: Date.now(),
    updated: Date.now(),
    isOpen: false,
    etag: `etag_${Date.now()}`,
  };
  await set(id, project, localStore);
  return project;
}

export async function saveBrowserProjectResource(
  id: string,
  resource: LocalBrowserProject["resource"],
  etag: string
): Promise<string> {
  const current = await get<LocalBrowserProject>(id, localStore);
  if (!current) throw new Error("Project not found");
  if (!etag) throw new Error("etag is required");
  if (current.etag !== etag) throw new Error(`etag mismatch: ${current.etag} !== ${etag}`);
  const newEtag = `etag_${Date.now()}`;
  const project = { ...current, resource, updated: Date.now(), etag: newEtag };
  await set(id, project, localStore);
  return newEtag;
}

export async function saveBrowserProjectVaultData(
  id: string,
  data: object,
  etag: string,
  resource?: LocalBrowserProject["resource"]
): Promise<string> {
  const current = await get<LocalBrowserProject>(id, localStore);
  if (!current) throw new Error("Project not found");
  if (!etag) throw new Error("etag is required");
  if (current.etag !== etag) throw new Error(`etag mismatch: ${current.etag} !== ${etag}`);
  const newEtag = `etag_${Date.now()}`;
  const project = {
    ...current,
    vaultData: data,
    resource: resource || current.resource,
    updated: Date.now(),
    etag: newEtag,
  };
  await set(id, project, localStore);
  return newEtag;
}

export async function saveBrowserProjectExtraData(id: string, data: object, etag: string): Promise<string> {
  const current = await get<LocalBrowserProject>(id, localStore);
  if (!current) throw new Error("Project not found");
  if (!etag) throw new Error("etag is required");
  if (current.etag !== etag) throw new Error(`etag mismatch: ${current.etag} !== ${etag}`);
  const newEtag = `etag_${Date.now()}`;
  const newExtraData = { ...(current.extraData || {}), ...data };
  const project = {
    ...current,
    extraData: newExtraData,
    updated: Date.now(),
    etag: newEtag,
  };
  await set(id, project, localStore);
  return newEtag;
}

export async function getLatestEtag(id: string): Promise<string | null> {
  const current = await get<LocalBrowserProject>(id, localStore);
  return current?.etag || null;
}

export async function deleteBrowserProject(id: string): Promise<void> {
  await del(id, localStore);
}

export async function deleteAllBrowserProjects(): Promise<void> {
  const projectIds = await keys(localStore);
  await delMany(projectIds, localStore);
}

export async function getBrowserGlobalPluginConfig(): Promise<Config["plugins"]> {
  if (!globalPluginConfigStore) {
    return { apps: {} };
  }

  return (await get<Config["plugins"]>(globalPluginConfigKey, globalPluginConfigStore)) || { apps: {} };
}

export async function saveBrowserGlobalPluginConfig(config: Config["plugins"]): Promise<void> {
  if (!globalPluginConfigStore) {
    return;
  }

  await set(globalPluginConfigKey, config || { apps: {} }, globalPluginConfigStore);
}

export function useBrowserGlobalPluginConfig() {
  const query = useQuery({
    queryKey: ["browser-global-plugin-config"],
    queryFn: getBrowserGlobalPluginConfig,
  });

  const save = useMutation({
    mutationFn: saveBrowserGlobalPluginConfig,
    onSuccess: (_data, config) => {
      queryClient.setQueryData(["browser-global-plugin-config"], config || { apps: {} });
    },
    mutationKey: ["save-browser-global-plugin-config"],
  });

  const saveGlobalPluginConfig = useCallback(
    async (config: Config["plugins"]) => {
      await save.mutateAsync(config || { apps: {} });
    },
    [save]
  );

  return {
    globalPluginConfig: query.data || { apps: {} },
    isGlobalPluginConfigLoading: query.isLoading,
    globalPluginConfigError: query.error,
    saveGlobalPluginConfig,
  };
}

export function useBrowserProject(id: string) {
  const etag = useRef<string | null>(null);
  const vaultRef = useRef<{ id: string; vault: Vault } | null>(null);
  if (vaultRef.current?.id !== id) {
    vaultRef.current = { id, vault: new Vault() };
  }
  const vault = vaultRef.current.vault;
  useEffect(() => {
    setVaultReady(false);
  }, [vault]);
  const [staleEtag, setStaleEtag] = useState(true);
  const [vaultReady, setVaultReady] = useState(false);
  const {
    data: projectData,
    error,
    isError,
    isLoading,
    refetch: reopenProject,
  } = useQuery({
    queryFn: async () => {
      if (!id) throw new Error("id is required");
      const project = await openBrowserProject(id);
      vault.getStore().setState({ iiif: project.project.vaultData as any });
      setVaultReady(true);
      etag.current = project.project.etag;
      setStaleEtag(false);
      return project;
    },
    queryKey: ["browser-project", id],
    refetchInterval: false,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const userForceUpdate = useMutation({
    mutationFn: async () => {
      const newEtag = await getLatestEtag(id);
      etag.current = newEtag;
    },
    mutationKey: ["force-reopen-browser-project", id],
  });

  const saveExtraData = useMutation({
    mutationFn: async (data: object, force = false) => {
      if (force) etag.current = await getLatestEtag(id);
      if (!projectData) throw new Error("project not loaded");
      if (!etag.current) throw new Error("etag not set");
      const newEtag = await saveBrowserProjectExtraData(id, data, etag.current!);
      etag.current = newEtag;
      queryClient.setQueryData(["browser-project", id], {
        project: {
          ...projectData.project,
          extraData: { ...(projectData.project.extraData || {}), ...data },
        },
        wasAlreadyOpen: projectData.wasAlreadyOpen,
      });
    },
    onError: (error) => {
      console.log("error", error);
      setStaleEtag(true);
    },
    mutationKey: ["save-browser-project-extra-data", id],
  });

  const saveProjectConfig = useCallback(
    async (config: Partial<Config>) => {
      const { mergePartialConfig } = await import("@manifest-editor/shell");
      return saveExtraData.mutateAsync({
        config: mergePartialConfig(projectData?.project.extraData?.config || {}, config),
      });
    },
    [projectData?.project.extraData?.config, saveExtraData]
  );

  const saveResource = useMutation({
    mutationFn: async (data: LocalBrowserProject["resource"], force = false) => {
      if (force) etag.current = await getLatestEtag(id);
      if (!projectData) throw new Error("project not loaded");
      if (!etag.current) throw new Error("etag not set");
      const newEtag = await saveBrowserProjectResource(id, data, etag.current!);
      etag.current = newEtag;
      queryClient.setQueryData(["browser-project", id], {
        project: { ...projectData.project, resource: data },
        wasAlreadyOpen: projectData.wasAlreadyOpen,
      });
    },
    onError: (error) => {
      console.log("error", error);
      setStaleEtag(true);
    },
    mutationKey: ["save-browser-project-resource", id],
  });

  const saveVaultData = useMutation({
    mutationFn: async ({ force = false, resource }: { force?: boolean; resource?: object } = {}) => {
      if (force) etag.current = await getLatestEtag(id);
      if (!projectData) return null;
      if (!etag.current) throw new Error("etag not set");
      const data = vault.getState().iiif;

      const manifests = Object.keys(data.entities.Manifest || {});
      const collections = Object.keys(data.entities.Manifest || {});

      if (manifests.length + collections.length === 0) {
        // Ignore empty vaults.
        return;
      }

      etag.current = await saveBrowserProjectVaultData(id, data, etag.current!, resource as any);
      queryClient.setQueryData(["browser-project", id], {
        project: { ...projectData.project, vaultData: data },
        wasAlreadyOpen: projectData.wasAlreadyOpen,
      });
    },
    onError: (error) => {
      console.log("error", error);
      setStaleEtag(true);
    },
    mutationKey: ["save-browser-project-vault-data", id],
  });

  const closeProject = useMutation({
    mutationFn: async () => {
      try {
        await saveVaultData.mutateAsync({ force: false });
      } catch (e) {}
      await closeBrowserProject(id);
    },
    onSuccess: async () => {
      // etag.current = null;
    },
    mutationKey: ["close-browser-project", id],
  });

  useEffect(() => {
    return () => {
      closeProject.mutate();
    };
  }, []);

  // Before the window closes.
  useEffect(() => {
    window.addEventListener("beforeunload", async (e) => {
      await closeProject.mutateAsync();
    });
  }, []);

  return {
    staleEtag,
    vault,
    vaultReady,
    projectError: error,
    isProjectLoading: isLoading,
    isProjectError: isError,
    wasAlreadyOpen: projectData?.wasAlreadyOpen,
    projectConfig: projectData?.project?.extraData?.config as Partial<Config> | undefined,
    saveProjectConfig,
    project: projectData?.project,
    saveExtraData,
    saveResource,
    saveVaultData,
    closeProject,
    reopenProject,
    userForceUpdate,
  };
}

export async function createBlankExhibition() {
  const id = randomId();
  const manifest = {
    "@context": "http://iiif.io/api/presentation/3/context.json",
    id: `https://example.org/${id}`,
    type: "Manifest",
    label: {
      en: ["New Exhibition"],
    },
    items: [],
  };

  const vault = new Vault();
  vault.loadCollectionSync(manifest.id, manifest);
  const vaultData = vault.getState().iiif;

  const project = await createBrowserProject(
    id,
    {
      id: manifest.id,
      type: "Manifest",
      label: { en: ["New Exhibition"] },
      thumbnail: "",
      preset: "exhibition",
    },
    { id: "blank-exhibition", type: "Template" },
    vaultData,
    {}
  );

  return project;
}

export async function createBlankCollection() {
  const id = randomId();
  const collection = {
    "@context": "http://iiif.io/api/presentation/3/context.json",
    id: `https://example.org/${id}`,
    type: "Collection",
    label: {
      en: ["Blank Collection"],
    },
    items: [],
  };

  const vault = new Vault();
  vault.loadCollectionSync(collection.id, collection);
  const vaultData = vault.getState().iiif;

  const project = await createBrowserProject(
    id,
    {
      id: collection.id,
      type: "Collection",
      label: { en: ["Blank Collection"] },
      thumbnail: "",
    },
    { id: "blank-collection", type: "Template" },
    vaultData,
    {}
  );

  return project;
}

export interface NotebookProjectInput {
  markdown: string;
  noteTitle: string;
  noteId?: string;
  label?: string;
  source?: LocalBrowserProject["source"];
  extraData?: LocalBrowserProject["extraData"];
}

/** Create a fresh empty manifest and persist its notebook seed in the project itself. */
export async function createNotebookProject(input: NotebookProjectInput) {
  const { mergePartialConfig } = await import("@manifest-editor/shell");
  return createBlankManifestProject(
    input.label ?? "Blank Manifest",
    input.source ?? { id: "notebook-project", type: "Template" },
    {
      ...input.extraData,
      config: mergePartialConfig(input.extraData?.config, {
        notebook: {
          enabled: true,
          initialNotes: [
            { id: input.noteId ?? "project-instructions", title: input.noteTitle, markdown: input.markdown },
          ],
        },
      }) as Config,
    }
  );
}

export async function createBlankManifest() {
  return createBlankManifestProject("Blank Manifest", { id: "blank-manifest", type: "Template" }, {});
}

async function createBlankManifestProject(
  label: string,
  source: LocalBrowserProject["source"],
  extraData: LocalBrowserProject["extraData"]
) {
  const id = randomId();
  const manifest = {
    "@context": "http://iiif.io/api/presentation/3/context.json",
    id: `https://example.org/${id}`,
    type: "Manifest",
    label: {
      en: [label],
    },
    items: [],
  };

  const vault = new Vault();
  vault.loadManifestSync(manifest.id, manifest);
  const vaultData = vault.getState().iiif;

  const project = await createBrowserProject(
    id,
    {
      id: manifest.id,
      type: "Manifest",
      label: { en: [label] },
      thumbnail: "",
    },
    source,
    vaultData,
    extraData
  );

  return project;
}

export async function createManifestFromJson(json: any, extra: any = {}) {
  const vault = new Vault();
  vault.loadManifestSync(json.id, json);
  return createManifestFromVault(vault, json.id, extra);
}

export async function createManifestFromVault(vault: Vault, manifestId: string, extra: any = {}) {
  const { projectId, ...extraFields } = extra;
  const id = projectId || randomId();
  const manifest = vault.get({ id: manifestId, type: "Manifest" });
  if (!manifest) throw new Error("Manifest not found");

  const vaultData = vault.getState().iiif;

  const thumbnailHelper = createThumbnailHelper(vault);
  const thumbnail = await thumbnailHelper.getBestThumbnailAtSize(
    manifest,
    {
      width: 256,
      height: 256,
    },
    true
  );
  const thumb = thumbnail?.best?.id;

  const project = await createBrowserProject(
    id,
    {
      id: manifest.id,
      type: "Manifest",
      label: manifest.label || { en: ["Untitled manifest"] },
      thumbnail: thumb || "",
    },
    { id: manifestId, type: "Import" },
    vaultData,
    extraFields
  );

  return project;
}

export async function createManifestFromId(url: string, extra: any = {}) {
  const { projectId, ...extraFields } = extra;
  const id = projectId || randomId();
  const vault = new Vault();
  const manifest = await vault.loadManifest(url);

  if (!manifest) throw new Error("Manifest not found");

  const vaultData = vault.getState().iiif;

  const thumbnailHelper = createThumbnailHelper(vault);
  const thumbnail = await thumbnailHelper.getBestThumbnailAtSize(
    manifest,
    {
      width: 256,
      height: 256,
    },
    true
  );
  const thumb = thumbnail?.best?.id;

  const project = await createBrowserProject(
    id,
    {
      id: manifest.id,
      type: "Manifest",
      label: manifest.label || { en: ["Untitled manifest"] },
      thumbnail: thumb || "",
    },
    { id: url, type: "Template" },
    vaultData,
    extraFields
  );

  return project;
}

export async function createCollectionFromId(url: string, extra: any = {}) {
  const { projectId, ...extraFields } = extra;
  const id = projectId || randomId();
  const vault = new Vault();
  const collection = await vault.loadCollection(url);

  if (!collection) throw new Error("Collection not found");

  const vaultData = vault.getState().iiif;

  const project = await createBrowserProject(
    id,
    {
      id: collection.id,
      type: "Collection",
      label: collection.label || { en: ["Untitled Collection"] },
      thumbnail: "",
    },
    { id: url, type: "Template" },
    vaultData,
    extraFields
  );

  return project;
}
