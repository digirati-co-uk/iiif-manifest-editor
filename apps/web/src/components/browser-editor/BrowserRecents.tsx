"use client";

import { cleanImageServiceIds } from "@manifest-editor/ui/helpers/clean-image-service-ids";
import { useTranslations } from "@manifest-editor/i18n";

import { Vault } from "@iiif/helpers";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { Button, Dialog, DialogTrigger, Popover } from "react-aria-components";
import { LocaleString } from "react-iiif-vault";
import { queryClient } from "../site/Provider";
import { deleteBrowserProject, internal_getBrowserProjectById, listBrowserProjects } from "./browser-state";

export default function BrowserRecents() {
  const webT = useTranslations("web");

  const router = useRouter();
  const searchParams = useSearchParams();
  const projects = useQuery({
    queryKey: ["browser-projects"],
    queryFn: listBrowserProjects,
    select: (projects) => projects.filter((project) => !project.extraData?.tutorial),
  });

  useEffect(() => {
    if (projects.isFetched && !searchParams.get("tab")) {
      const newTab = !projects.data || !projects.data.length ? "examples" : "recent";
      if (searchParams.get("tab") !== newTab) {
        router.replace(`?tab=${newTab}`, { scroll: false });
      }
    }
  }, [projects.isFetched, projects.data, router, searchParams]);

  if (projects.isPending) return <output>{webT("feedback.loading")}</output>;
  if (projects.isError) return <p role="alert">{webT("feedback.projectFailed")}</p>;

  return (
    <div className="grid grid-md gap-4">
      {projects.data?.map((project) => (
        <div className="relative" key={project.id}>
          <ProjectContextualMenu id={project.id} />
          <Link href={`/editor/${project.id}${project.resource.preset ? `/${project.resource.preset}` : ""}`}>
            <div className="border flex flex-col rounded hover:border-me-primary-500 overflow-hidden">
              <div className="bg-gray-200 w-full h-48 transition-transform">
                {project.resource.thumbnail ? (
                  <img src={project.resource.thumbnail} alt="" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-black/60">
                    {webT("projects.noThumbnail")}
                  </div>
                )}
              </div>
              <LocaleString className="underline p-3 text-sm text-center w-full h-20 flex items-center justify-center overflow-hidden text-ellipsis">
                {project.resource.label}
              </LocaleString>
            </div>
          </Link>
        </div>
      ))}
    </div>
  );
}

function MoreIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" fill="#5f6368" viewBox="0 -960 960 960" {...props}>
      <path
        d="M480-160q-33 0-56.5-23.5T400-240q0-33 23.5-56.5T480-320q33 0 56.5 23.5T560-240q0 33-23.5 56.5T480-160Zm0-240q-33 0-56.5-23.5T400-480q0-33 23.5-56.5T480-560q33 0 56.5 23.5T560-480q0 33-23.5 56.5T480-400Zm0-240q-33 0-56.5-23.5T400-720q0-33 23.5-56.5T480-800q33 0 56.5 23.5T560-720q0 33-23.5 56.5T480-640Z"
        fill="currentColor"
      />
    </svg>
  );
}

function ProjectContextualMenu({ id }: { id: string }) {
  const webT = useTranslations("web");

  function doDelete() {
    const confirmed = confirm(webT("projects.deleteConfirm"));
    if (confirmed) {
      deleteBrowserProject(id).then(() => {
        queryClient.invalidateQueries({ queryKey: ["browser-projects"] });
      });
    }
  }

  async function doDownload() {
    const project = await internal_getBrowserProjectById(id);
    if (project) {
      const fullData = JSON.stringify(project, null, 2);
      // Do download
      const blob = new Blob([fullData], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `me-${project.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }
  }

  async function doDownloadManifest() {
    const project = await internal_getBrowserProjectById(id);
    if (project) {
      const vault = new Vault();
      vault.getStore().setState({ iiif: project.vaultData as any });
      const item = vault.get(project.resource);
      const manifestJson = cleanImageServiceIds(vault.toPresentation3(item));
      const fullData = JSON.stringify(manifestJson, null, 2);
      // Do download
      const blob = new Blob([fullData], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `manifest-${project.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }
  }

  return (
    <DialogTrigger>
      <Button
        aria-label={webT("projects.actions")}
        className="bg-me-gray-700/50 text-white/80 hover:text-white absolute right-2 top-2 p-0.5 text-2xl rounded-full"
      >
        <MoreIcon aria-hidden="true" />
      </Button>
      <Popover placement="bottom left">
        <Dialog className="bg-white/95 p-0.5 shadow-md rounded-md animate-fadeIn w-44 flex flex-col items-start gap-1 focus:outline-none text-sm border border-[#000] border-opacity-10 backdrop-blur">
          <Link
            className="w-full hover:bg-me-primary-100/50 rounded py-1 px-2 focus-visible:bg-me-primary-100/50"
            href={`/editor/${id}`}
          >
            {webT("actions.open")}
          </Link>
          <Button
            className="w-full hover:bg-me-primary-100/50 rounded py-1 px-2 focus-visible:bg-me-primary-100/50 text-left"
            onPress={doDownloadManifest}
          >
            {webT("actions.download")}
          </Button>
          <Button
            className="w-full hover:bg-me-primary-100/50 rounded py-1 px-2 focus-visible:bg-me-primary-100/50 text-left"
            onPress={doDownload}
          >
            {webT("projects.debugDownload")}
          </Button>
          <Button
            className="w-full hover:bg-me-primary-100/50 rounded py-1 px-2 focus-visible:bg-me-primary-100/50 text-left"
            onPress={doDelete}
          >
            {webT("actions.delete")}
          </Button>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
