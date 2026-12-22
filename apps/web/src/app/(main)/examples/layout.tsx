import { ManifestEditorLogo } from "@manifest-editor/components";
import Link from "next/link";
import { HeaderLanguageMenu } from "../../../components/site/HeaderLanguageMenu";
import { GlobalNav } from "../../../components/site/GlobalNav";

export default function ExamplesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col h-[100vh]">
      <header className="flex flex-wrap w-full gap-2 py-2 px-4 items-center border-b">
        <Link href="/" className="flex justify-start">
          <ManifestEditorLogo className="me-logo h-[27px] w-[206px]" />
        </Link>
        <div className="flex-1" />
        <HeaderLanguageMenu />
        <div>
          <GlobalNav />
        </div>
      </header>

      {children}
    </div>
  );
}
