import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { newSave, readSave, writeSave } from "@rube/core";
import { openIdbStore, throttledSaver } from "../src/save-store.js";

describe("IndexedDB save store", () => {
  it("survives a reload: a new store over the same database reads what the old one wrote", async () => {
    const factory = new IDBFactory();
    const first = openIdbStore("rube-test", factory);
    expect(await first.load()).toBeNull();
    const save = newSave();
    const garage = save.workshops["garage"];
    if (!garage) throw new Error("no garage");
    garage.coins = 123.5;
    garage.machine.parts.push({ part: "bin", x: 2, y: 3, rot: 0 });
    await first.save(writeSave(save));

    const second = openIdbStore("rube-test", factory); // "after a reload"
    const json = await second.load();
    expect(json).not.toBeNull();
    expect(readSave(JSON.parse(json ?? "null"))).toEqual(save);
    await second.clear();
    expect(await second.load()).toBeNull();
  });
});

describe("throttledSaver", () => {
  it("coalesces requests and flushes on demand", async () => {
    let writes = 0;
    const saver = throttledSaver(async () => {
      writes++;
    }, 10_000);
    saver.request();
    saver.request();
    expect(writes).toBe(0);
    await saver.flush();
    expect(writes).toBe(1);
  });
});
