export async function readPlannerResponse(response: Response, onStage: (label: string) => void) {
  if (!response.body || !response.headers.get("content-type")?.includes("application/x-ndjson")) {
    const result = await response.json();
    if (!response.ok) throw Error(result.error || "Intelligence request failed.");
    return result;
  }
  let pending = "";
  let result;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += value;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.stage) onStage(event.stage);
        if (event.result) {
          if (event.status >= 400) throw Error(event.result.error || "Intelligence request failed.");
          result = event.result;
        }
      }
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
  if (!result) throw Error("The intelligence stream ended before returning a result.");
  return result;
}
