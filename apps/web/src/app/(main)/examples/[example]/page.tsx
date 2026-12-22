"use client";

import { useTranslations } from "@manifest-editor/i18n";
import Link from "next/link";
import dynamic from "next/dynamic";
import { use } from "react";
import allExamples from "../../../../../../../examples.json";

const { examples } = allExamples;

const ExampleEditor = dynamic(() => import("../../../../components/example-editor/ExampleEditor"), {
  ssr: false,
});

export default function ExamplePage(props: { params: Promise<{ example: string }> }) {
  const webT = useTranslations("web");

  const params = use(props.params);
  const example = examples.find((e) => e.id === params.example);

  if (!example) {
    return (
      <div className="p-4">
        <p>{webT("examples.notFound")}</p>
        <Link className="underline" href="/?tab=examples">
          {webT("examples.all")}
        </Link>
      </div>
    );
  }

  const index = examples.indexOf(example);

  return <ExampleEditor key={example.id} example={example} previous={examples[index - 1]} next={examples[index + 1]} />;
}
