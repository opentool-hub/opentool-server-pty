import {
  CliArguments,
  CLI_ARGUMENT_APIKEYS,
  CLI_ARGUMENT_HOST,
  CLI_ARGUMENT_PORT,
  CLI_ARGUMENT_TAG,
  DEFAULT_TOOL_HOST,
  DEFAULT_TOOL_PORT,
  DEFAULT_TOOL_TAG,
} from "opentool-ts";

export { CLI_ARGUMENT_APIKEYS, CLI_ARGUMENT_HOST, CLI_ARGUMENT_PORT, CLI_ARGUMENT_TAG };

export interface ServerCliOptions {
  tag: string;
  host: string;
  port: number;
  apiKeys: string[];
}

export function parseServerCliOptions(argv: string[]): ServerCliOptions {
  const values = new CliArguments(argv).parse();
  const portValue = typeof values[CLI_ARGUMENT_PORT] === "string" ? values[CLI_ARGUMENT_PORT] : undefined;
  const apiKeys = values[CLI_ARGUMENT_APIKEYS];
  const port = portValue == null ? DEFAULT_TOOL_PORT : Number.parseInt(portValue, 10);

  return {
    tag: typeof values[CLI_ARGUMENT_TAG] === "string" && values[CLI_ARGUMENT_TAG].length > 0
      ? values[CLI_ARGUMENT_TAG]
      : DEFAULT_TOOL_TAG,
    host: typeof values[CLI_ARGUMENT_HOST] === "string" && values[CLI_ARGUMENT_HOST].length > 0
      ? values[CLI_ARGUMENT_HOST]
      : DEFAULT_TOOL_HOST,
    port: Number.isFinite(port) && port > 0 ? port : DEFAULT_TOOL_PORT,
    apiKeys: Array.isArray(apiKeys) ? apiKeys.filter(Boolean) : [],
  };
}
