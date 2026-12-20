import { defineConfig } from "@playwright/test";

// Runs against the local app by default; BASE_URL=https://<public link> checks the shared link the same way.
export default defineConfig({
  testDir: "./tests",
  timeout: 90_000,
  workers: 1, // one browser at a time: the desks share one server and one session store
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.BASE_URL || "http://127.0.0.1:3100",
    channel: "chrome", // the installed Chrome: no browser download
    viewport: { width: 1536, height: 860 },
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--mute-audio"] },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
