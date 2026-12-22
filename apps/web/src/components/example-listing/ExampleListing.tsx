import { AudioIcon, VideoIcon } from "@manifest-editor/components";
import { useTranslations } from "@manifest-editor/i18n";
import Link from "next/link";
import { useState } from "react";
import styles from "./examples.module.css";

export interface Example {
  id: string;
  label: string;
  source: string;
  description: string;
  url: string;
  thumbnail?: string;
  media?: string;
}

function Thumbnail({ example }: { example: Example }) {
  const t = useTranslations("web");
  const [failed, setFailed] = useState(false);
  return (
    <div className={styles.thumbnail}>
      {example.thumbnail && !failed ? (
        // eslint-disable-next-line next/no-img-element -- IIIF providers already serve sized thumbnails.
        <img src={example.thumbnail} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : example.media === "Sound" ? (
        <AudioIcon aria-hidden />
      ) : example.media === "Video" ? (
        <VideoIcon aria-hidden />
      ) : (
        t("projects.noThumbnail")
      )}
    </div>
  );
}

export function ExampleListing({ examples }: { examples: Example[] }) {
  const t = useTranslations("web");
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const matches = examples.filter(({ label, description, source, media }) =>
    [label, source, description, media].join(" ").toLowerCase().includes(query)
  );

  return (
    <section className={styles.library}>
      <div className={styles.tools}>
        <p>{t("examples.intro")}</p>
        <input
          type="search"
          placeholder={t("examples.search")}
          aria-label={t("examples.search")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {!matches.length && <output>{t("examples.empty")}</output>}
      <div className={styles.grid}>
        {matches.map((example) => (
          <Link key={example.id} href={`/examples/${example.id}`} className={styles.card}>
            <Thumbnail example={example} />
            <div className={styles.caption}>
              <small>{example.source}</small>
              <h2>{example.label}</h2>
              <p>{example.description}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
