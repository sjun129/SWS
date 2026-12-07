import { HttpLocalizer, MockLocalizer, type LocalizeRequest } from "../vps/localizer";

const req: LocalizeRequest = {
  imageUri: "file:///tmp/frame.jpg",
  intrinsics: { fx: 800, fy: 800, cx: 512, cy: 384, width: 1024, height: 768 },
  arPose: { position: [0, 0, 0], rotation: [0, 0, 0, 1] },
  mapId: "seomyeon-v1",
};
const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});

test("MockLocalizer success / failure", async () => {
  const ok = await new MockLocalizer({ pose: { position: [1, 2, 3], rotation: [0, 0, 0, 1] } }).localize(req);
  expect(ok).toMatchObject({ success: true, pose: { position: [1, 2, 3] } });
  expect(await new MockLocalizer({ successRate: 0 }).localize(req)).toMatchObject({ success: false, reason: "no_match" });
});

test("HttpLocalizer posts multipart to /v1/localize and parses the result", async () => {
  const body = {
    success: true,
    pose: { position: [12.4, -3.1, 45], rotation: [0.01, 0.71, -0.02, 0.7] },
    confidence: 0.86,
    inliers: 412,
    elapsedMs: 640,
  };
  const fetchMock = jest.fn(async (_url: string, _init: RequestInit) => ({ ok: true, status: 200, json: async () => body }));
  global.fetch = fetchMock as unknown as typeof fetch;

  const res = await new HttpLocalizer("https://vps.example/").localize(req);
  expect(res).toMatchObject(body);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("https://vps.example/v1/localize");
  expect(init.method).toBe("POST");
  expect(init.body).toBeInstanceOf(FormData);
});

test("HttpLocalizer times out -> success:false, reason:timeout", async () => {
  global.fetch = ((_url: string, init: RequestInit) =>
    new Promise((_resolve, reject) => {
      init.signal!.addEventListener("abort", () => reject(new Error("aborted")));
    })) as unknown as typeof fetch;
  const res = await new HttpLocalizer("https://vps.example", 50).localize(req);
  expect(res).toMatchObject({ success: false, reason: "timeout" });
});

test("HttpLocalizer maps HTTP and network errors", async () => {
  global.fetch = (async () => ({ ok: false, status: 503 })) as unknown as typeof fetch;
  expect(await new HttpLocalizer("https://vps.example").localize(req)).toMatchObject({ success: false, reason: "http_503" });
  global.fetch = (async () => {
    throw new Error("offline");
  }) as unknown as typeof fetch;
  expect(await new HttpLocalizer("https://vps.example").localize(req)).toMatchObject({ success: false, reason: expect.stringMatching(/^network_error: /) });
});
