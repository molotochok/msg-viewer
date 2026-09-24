import html from 'bun-plugin-html';
import type { BunPlugin } from 'bun';
import * as fs from 'fs/promises';
import * as path from 'path';

// bun-plugin-html's internal resolver drops import attributes, so
// `import template from "./index.html" with { type: "text" }` inside components
// falls back to Bun's html loader. Load those templates as text ourselves.
const componentTemplates: BunPlugin = {
  name: "component-templates",
  setup(build) {
    build.onLoad({ filter: /\/components\/.*\.html$/ }, async ({ path: filePath }) => ({
      contents: await Bun.file(filePath).text(),
      loader: "text",
    }));
  },
};

const SOURCE_DIR = "./lib";
const DEST_DIR = "./build";

try {
  await clearDestDir();
  await createDestDir();
  await copyResourceFiles();
  await build();
} catch(err) {
  console.error("Failed to build. Error: ", err);
}

async function copyResourceFiles() {
  const resourceDir = path.join(SOURCE_DIR, "resources");
  console.log(`Copying resources from "${resourceDir}" to "${DEST_DIR}".`);
  
  try {
    const files = await fs.readdir(resourceDir);
    for (const file of files) {
      try {
        await fs.copyFile(path.join(resourceDir, file), path.join(DEST_DIR, file));
        console.log(`File "${file}" copied successfully!`);
      } catch(err) {
        console.error(`Failed to copy file "${file}".`);
        throw err;
      }
    }
    
    console.log("Resource files copied successfully!\n");
  } catch (err) {
    console.error(`Failed to read resource directory "${resourceDir}".`);
  }
}

async function build() {
  console.log("Building...");

  try {
    await Bun.build({
      entrypoints: ["./lib/index.html"],
      outdir: DEST_DIR,
      minify: true,
      plugins: [
        componentTemplates,
        html({ inline: true }),
      ],
    });
    console.log("Build succeeded!\n");
  } catch(err) {
    // bun-plugin-html writes the output itself and then throws this sentinel
    // instead of returning build outputs. The build already succeeded here.
    if (isPluginOutputError(err)) {
      console.log("Build succeeded!\n");
      return;
    }
    console.error("Failed to build.");
    throw err;
  }
}

function isPluginOutputError(err: unknown): boolean {
  const errors = err instanceof AggregateError ? err.errors : [err];
  return errors.some((e) => String((e as Error)?.message)
    .includes("bun-plugin-html does not support output information"));
}

async function clearDestDir() {
  console.log(`Clearing destination folder "${DEST_DIR}".`);
  try {
    await fs.rm(DEST_DIR, { recursive: true, force: true });
    console.log(`Destination folder "${DEST_DIR}" cleared successfully!\n`);
  } catch(err) {
    console.error(`Failed to clear destination folder "${DEST_DIR}". Error: `, err);
    throw err;
  }
}

async function createDestDir(){
  console.log(`Creating destination folder "${DEST_DIR}".`);
  try {
    await fs.mkdir(DEST_DIR, { recursive: true });
    console.log(`Successfully created destination folder "${DEST_DIR}".\n`);
  } catch(err) {
    console.error(`Failed to create destination folder "${DEST_DIR}".`);
  }
}