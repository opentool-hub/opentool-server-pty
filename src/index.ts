import "reflect-metadata";
import { OpenToolServer, Server } from "opentool-ts";
import { parseServerCliOptions } from "./cli";
import { PtyTool } from "./pty-tool";

async function main(): Promise<void> {
  const options = parseServerCliOptions(process.argv.slice(2));
  const tool = new PtyTool();
  const server: Server = new OpenToolServer(tool, options.tag, {
    ip: options.host,
    port: options.port,
    apiKeys: options.apiKeys,
  });

  await server.start();

  let shuttingDown = false;
  const shutdown = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    await tool.dispose();
    await server.stop();
  };
  process.once("SIGINT", () => { void shutdown().catch((error) => console.error("Shutdown failed:", error)); });
  process.once("SIGTERM", () => { void shutdown().catch((error) => console.error("Shutdown failed:", error)); });
}

main().catch((error) => {
  console.error("Failed to start opentool-server-pty:", error);
  process.exit(1);
});
