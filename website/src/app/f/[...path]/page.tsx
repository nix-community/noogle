import { HighlightBaseline } from "@/components/HighlightBaseline";
import { ShareButton } from "@/components/ShareButton";
import { BackButton } from "@/components/BackButton";
import {
  data,
  upstreamInfo,
  nixInfo,
  language,
  builtinImpls,
} from "@/models/data";
import type { Document } from "@/types/bindings/Document";
import { getPrimopDescription } from "@/models/primop";
import { extractExcerpt, extractHeadings, parseMd } from "@/utils";
import { Box, Divider, Typography, Link, Chip } from "@mui/material";
import {
  findType,
  interpretType,
  nixosSetOf,
  qualifiedName,
} from "@/models/nix";
import { FilterProvider } from "@/components/layout/filterContext";
import React, { Suspense } from "react";
import { PositionLink } from "@/components/PositionLink";
import { SearchNav } from "@/components/SearchNav";

import { Metadata, ResolvingMetadata } from "next";
import { LastUpdatedFromCommit } from "@/components/LastUpdatedFromCommit";

// Important the key ("path") in the returned dict MUST match the dynamic path segment ([...path])
export async function generateStaticParams(): Promise<{ path: string[] }[]> {
  const paths = data.map((docItem) => {
    return {
      path: docItem.meta.path.map((s) => s),
    };
  });
  return paths;
}

interface TocProps {
  mdxSource: string;
  title?: string;
}

const Toc = async (props: TocProps) => {
  const { mdxSource, title } = props;
  const headings = await extractHeadings(mdxSource);

  return (
    <Box
      data-pagefind-ignore="all"
      sx={{
        display: {
          xs: "none",
          md: "block",
        },
        position: "sticky",
        top: "3.7rem",
        p: 2,
        order: 3,
        whiteSpace: "nowrap",
      }}
    >
      <Typography variant="subtitle1" component={"div"}>
        On this page
      </Typography>
      <Box sx={{ display: "flex", flexDirection: "column" }}>
        {title && (
          <Link rel="canonical" href={`#${title}`}>
            <Typography
              variant="body2"
              sx={{
                justifyContent: "start",
                textTransform: "none",
                color: "text.primary",
                py: 0.5,
              }}
            >
              {title}
            </Typography>
          </Link>
        )}
        {headings.map((h, idx) => (
          <Link rel="canonical" key={idx} href={`#${h.id}`}>
            <Typography
              variant="body2"
              sx={{
                justifyContent: "start",
                textTransform: "none",
                color: "text.primary",
                pl: h.level,
                py: 0.5,
              }}
            >
              <span dangerouslySetInnerHTML={{ __html: h.value }} />
            </Typography>
          </Link>
        ))}
      </Box>
    </Box>
  );
};

const usageAnchorId = "usage-examples";

const MDX = async ({ source }: { source: string }) => {
  const html = await parseMd(source);

  return <div dangerouslySetInnerHTML={{ __html: String(html.value) }} />;
};

function getLanguageDocs(item: Document) {
  const name = item.meta?.path && item.meta.path[item.meta.path.length - 1];
  const language_info =
    name in language && language[name as keyof typeof language];
  return language_info;
}

export async function generateMetadata(
  { params }: { params: Promise<{ path: string[] }> },
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const resolvedParams = await params;
  // read route params
  const item: Document | undefined = data.find(
    (item) => item.meta.path.join(".") === resolvedParams.path.join("."),
  );

  // fetch data

  // optionally access and extend (rather than replace) parent metadata
  const keywords = item?.meta?.path || [];
  const alias_keywords = item?.meta.aliases?.flat() || [];

  // const name = item?.meta.path[item?.meta.path.length - 1];

  const content = item?.content?.content || "";

  // const summary = await extractExcerpt(content, 35);
  const description = await extractExcerpt(content, 200);

  const title = `${item?.meta.path.join(".")} - Nix function reference | Noogle`;

  const fullDescription =
    description && description.length < 110
      ? `${description} Find more Nix functions on Noogle.`
      : description;

  return {
    // should be 20-70 characters
    title,
    // should be 70-160 characters
    description: fullDescription,
    authors: [
      { name: "nixos", url: "https://nixos.org/" },
      { name: "nixpkgs", url: "https://github.com/NixOS/nixpkgs" },
      { name: "nix", url: "https://github.com/NixOS/nix" },
    ],
    abstract: item?.content?.content,
    keywords: [...keywords, ...alias_keywords],
    openGraph: {
      title,
      description: fullDescription,
      images: ["/og-image.png"],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: fullDescription,
      images: ["/og-image.png"],
    },
  };
}

// Multiple versions of this page will be statically generated
// using the `params` returned by `generateStaticParams`
export default async function Page(props: {
  params: Promise<{ path: string[] }>;
}) {
  const resolvedParams = await props.params;
  const item: Document | undefined = data.find(
    (item) => item.meta.path.join(".") === resolvedParams.path.join("."),
  );
  const mdxSource = item?.content?.content || "";
  const meta = item?.meta;

  const signature = meta?.signature || (item && findType(item)) || "";
  const { args: argTypes, returns: retTypes } = interpretType(
    meta?.path[meta?.path?.length - 1],
    signature,
  );

  // Some builtins can load external documentation from the official manual
  // This is configured via "salt" module
  const languageDocs = item && (await getLanguageDocs(item));

  const source = mdxSource;
  // Skip generating this builtin.
  // It is internal information of noogle.
  if (meta?.title === "builtins.lambdaMeta") {
    return undefined;
  }

  const { attr_position, lambda_position } = item?.meta || {};
  const contentPosition = item?.meta?.content_meta?.position;

  const isDeprecated = [attr_position, contentPosition, lambda_position]
    .filter(Boolean)
    .some((p) => p?.file?.includes("deprecated"));

  const expr_code = (meta?.lambda_expr || meta?.attr_expr) ?? null;

  const skipNixpkgsRender = !item?.content?.source?.position && meta?.is_primop;
  const isUnappliedPrimop = meta?.is_primop && !meta.count_applied;

  // in case source rendering is skipped, source is a primop
  // That mean language docs MUST exist (unless export is incomplete)
  const nixosSet = nixosSetOf(meta?.path);
  const usage =
    nixosSet && meta
      ? `## Usage\n\n${nixosSet.usageMarkdown(meta.path.slice(2))}`
      : "";
  const tocSource =
    (skipNixpkgsRender ? "" : source) +
    (languageDocs ? languageDocs?.doc : "") +
    usage;
  return (
    <>
      <Toc mdxSource={tocSource} title={item?.meta.title} />
      <Box
        component="main"
        data-pagefind-body
        sx={{
          maxWidth: "100vw",
          minHeight: "calc(100vh - 3.7rem)",
          overflow: "hidden",
          gridColumnStart: 2,
          p: { xs: 1, md: 2 },
          bgcolor: "background.paper",
        }}
      >
        <HighlightBaseline />
        {meta?.path &&
          meta.path.map((attr, idx, all) =>
            idx === all.length - 1 ? (
              <React.Fragment key={idx}>
                <meta data-pagefind-meta={`name:${attr}`} />
                <Box component="h2" sx={{ display: "none" }}>
                  {attr}
                </Box>
              </React.Fragment>
            ) : (
              <meta key={idx} data-pagefind-meta={`category:${attr}`} />
            ),
          )}
        <meta
          data-pagefind-sort="weight[data-weight]"
          data-weight={meta?.path?.at(0) === "builtins" ? "10" : "1"}
        />
        <Box>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              wordBreak: "break-word",
              flexWrap: "wrap",
            }}
          >
            <Suspense fallback={""}>
              <FilterProvider>
                <BackButton />
              </FilterProvider>
            </Suspense>
            {nixosSet && (
              // The global `a` color would override the chip text color,
              // so the link wraps the chip instead of rendering it.
              <Link href={`#${usageAnchorId}`} underline="none" sx={{ mr: 1 }}>
                <Chip clickable label={nixosSet.chipLabel} color="warning" />
              </Link>
            )}
            <Typography
              id={item?.meta.title}
              variant="h2"
              component={"h1"}
              data-pagefind-weight="100"
              sx={{
                marginRight: "auto",
              }}
            >
              {qualifiedName(item?.meta.path ?? [])
                .split(".")
                .map((p, idx) => (
                  <React.Fragment key={`${idx}-${p}`}>
                    {idx !== 0 && "."}
                    <span>{p}</span>
                  </React.Fragment>
                ))}
            </Typography>

            {meta?.is_primop && meta.count_applied == 0 && (
              <>
                <Chip
                  label="Primop"
                  color="primary"
                  sx={{ ml: "auto", maxWidth: "10rem" }}
                />
                {meta?.primop_meta?.experimental && (
                  <Chip
                    label={"Experimental"}
                    color="warning"
                    sx={{ ml: "auto", maxWidth: "10rem" }}
                  />
                )}
              </>
            )}
            {meta?.is_functor && (
              <Chip
                label={"Functor"}
                color="warning"
                sx={{ ml: "auto", maxWidth: "10rem" }}
              />
            )}
            <ShareButton />
          </Box>
          <Box sx={{ pl: 4, m: 1 }} data-pagefind-ignore="all">
            {meta?.is_primop &&
            meta.content_meta?.path?.includes("builtins") ? (
              <LastUpdatedFromCommit {...nixInfo} type="nix" />
            ) : (
              <LastUpdatedFromCommit {...upstreamInfo} type="nixpkgs" />
            )}
          </Box>
          {isDeprecated && (
            <Box sx={{ width: "100%", px: 4 }}>
              <Chip label="Deprecated" color="error" sx={{ width: "100%" }} />
            </Box>
          )}
          <Divider flexItem sx={{ mt: 2 }} />

          <Box sx={{ display: "block" }}>
            {argTypes.map((t, i) => (
              <meta key={i} data-pagefind-filter={`from:${t}`} />
            ))}
            {retTypes.map((t, i) => (
              <meta key={i} data-pagefind-filter={`to:${t}`} />
            ))}
          </Box>

          <Divider />
          {source && !skipNixpkgsRender && (
            <>
              <Typography
                variant="subtitle1"
                component={"h4"}
                sx={{
                  color: "text.secondary",
                  alignSelf: "center",
                  pb: 2,
                  textAlign: "center",
                }}
              >
                Nixpkgs manual
              </Typography>
              <MDX source={source} />
            </>
          )}
          {meta && <PositionLink meta={meta} content={item?.content} />}

          <Box>
            {languageDocs && (
              <>
                <Typography
                  variant="subtitle1"
                  component={"h4"}
                  sx={{
                    color: "text.secondary",
                    alignSelf: "center",
                    pb: 2,
                    textAlign: "center",
                  }}
                >
                  Nix manual
                </Typography>
                {meta?.primop_meta && (
                  <MDX source={getPrimopDescription(meta?.primop_meta)} />
                )}
                <Box sx={{ fontStyle: "italic", p: 1 }}>
                  <MDX source={languageDocs.doc} />
                </Box>
              </>
            )}
          </Box>
          {usage && (
            <Box id={usageAnchorId} data-pagefind-ignore="all">
              <MDX source={usage} />
            </Box>
          )}
          <div data-pagefind-ignore="all">
            {(expr_code ||
              !!meta?.aliases?.length ||
              (!!signature && !meta?.signature) ||
              meta?.is_functor) && (
              <>
                <Typography
                  variant="subtitle1"
                  component={"h4"}
                  sx={{
                    color: "text.secondary",
                    alignSelf: "center",
                    pb: 2,
                    textAlign: "center",
                  }}
                >
                  Noogle detected
                </Typography>
              </>
            )}
            {meta?.is_functor && (
              <>
                <Typography variant="h5" component={"div"}>
                  This is a Functor
                </Typography>
                <br />
                <Link rel="canonical" href="/md/tutorials/functors">
                  Learn about functors
                </Link>
              </>
            )}
            {!!meta?.aliases?.length && (
              <>
                <MDX source={`## Aliases`} />
                <ul>
                  {meta?.aliases?.map((a) => (
                    <li key={a.join(".")}>
                      <Link rel="canonical" href={`/f/${a.join("/")}`}>
                        {a.join(".")}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {!!signature && !meta?.signature && (
              <>
                <Typography
                  variant="h5"
                  component={"div"}
                  sx={{ color: "text.secondary" }}
                >
                  Detected Type
                </Typography>
                <MDX source={`\`\`\`haskell\n${signature.trim()}\n\`\`\`\n`} />
              </>
            )}
            {isUnappliedPrimop &&
              (() => {
                const builtinName = meta?.path?.[meta.path.length - 1];
                // Need to check hasOwn, because javascript adds prototype methods, which return true for index checks.
                // nice js footgun
                const impl =
                  builtinName && Object.hasOwn(builtinImpls, builtinName)
                    ? builtinImpls[builtinName]
                    : undefined;
                return (
                  <Box>
                    <MDX
                      source={`## Implementation
:::{.tip}
This function is implemented in c++ and is part of the native nix runtime.
${
  impl
    ? `
[\`${impl.file}:${impl.line}\`](https://github.com/NixOS/nix/blob/${nixInfo.rev}/${impl.file}#L${impl.line})

\`\`\`cpp
${impl.code?.trim() ?? ""}
\`\`\`
`
    : ""
}
:::
`}
                    />
                  </Box>
                );
              })()}
            {expr_code && (
              <Box>
                <MDX
                  source={`## Implementation
:::{.tip}
The following is the current implementation of this function.

\`\`\`nix
${expr_code.trim()}
\`\`\`

:::
`}
                />
              </Box>
            )}
          </div>
        </Box>
        <Divider flexItem sx={{ mt: 2 }} />
        <Suspense fallback={<div></div>}>
          <FilterProvider>
            <SearchNav />
          </FilterProvider>
        </Suspense>
      </Box>
    </>
  );
}
