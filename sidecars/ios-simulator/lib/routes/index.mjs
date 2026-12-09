import { sendJson } from "../utils.mjs";
import { handleAnnotationAndSidecarRoutes } from "./annotations.mjs";
import { handleDeviceRoutes } from "./devices.mjs";
import { handleInputRoutes } from "./input.mjs";
import { handleRecordingRoutes } from "./recording.mjs";

const ROUTE_HANDLERS = [
  handleDeviceRoutes,
  handleInputRoutes,
  handleRecordingRoutes,
  handleAnnotationAndSidecarRoutes,
];

export async function handleApi(req, res, url) {
  for (const handler of ROUTE_HANDLERS) {
    if (await handler(req, res, url)) return;
  }
  sendJson(res, 404, { error: "Not found" });
}
