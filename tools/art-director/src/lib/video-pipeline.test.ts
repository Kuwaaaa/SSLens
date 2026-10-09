import { describe, expect, test } from "bun:test";
import { parseSceneMetadata, rateToNumber } from "./video-pipeline";

describe("video pipeline helpers", () => {
  test("parses ffprobe frame rates", () => {
    expect(rateToNumber("30000/1001")).toBeCloseTo(29.970, 3);
    expect(rateToNumber("25/1")).toBe(25);
    expect(rateToNumber(undefined)).toBeNull();
  });

  test("pairs ffmpeg metadata timestamps with scene scores", () => {
    const output = [
      "[Parsed_metadata_1] frame:0 pts:120 pts_time:4.0",
      "[Parsed_metadata_1] lavfi.scene_score=0.421875",
      "[Parsed_metadata_1] frame:1 pts:210 pts_time:7.0",
      "[Parsed_metadata_1] lavfi.scene_score=0.8125",
    ].join("\n");
    expect(parseSceneMetadata(output)).toEqual([
      { timestampSec: 4, sceneScore: 0.421875 },
      { timestampSec: 7, sceneScore: 0.8125 },
    ]);
  });
});
