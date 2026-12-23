import { requestFixture } from "../testing/requestFixture.ts";
import type { TuiActivity, TuiSecretRequest } from "../connection/models.ts";
import { afterEach, describe, expect, it } from "@effect/vitest";
import {
  RuntimeRequestId,
  EventId,
  TurnId,
  type UploadChatImageAttachment,
  TurnItemId,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import { act } from "react";
import { TextAttributes, type ScrollBoxRenderable } from "@opentui/core";
import { MouseButtons } from "@opentui/core/testing";
import { makeClientFixture } from "../testing/clientFixture.ts";
import { createTuiTestDriver, type TuiTestDriver } from "../testing/driver.tsx";
import { AppShell } from "./AppShell.tsx";

const drivers = new Set<TuiTestDriver>();
afterEach(async () => {
  await Promise.all([...drivers].map((driver) => driver.close()));
  drivers.clear();
});
async function setup(
  kittyKeyboard = true,
  dispatch?: Parameters<typeof makeClientFixture>[0],
  loadImageAttachment?: (path: string) => Promise<UploadChatImageAttachment>,
) {
  const fixture = makeClientFixture(dispatch, loadImageAttachment);
  const driver = await createTuiTestDriver(<AppShell client={fixture.client} />, {
    width: 96,
    height: 28,
    kittyKeyboard,
  });
  drivers.add(driver);
  await driver.input.pressKey("RETURN");
  await driver.input.pressKey("RETURN");
  return { fixture, driver, id: fixture.details[0]!.id };
}
const rowOf = (driver: TuiTestDriver, id: string) =>
  driver.captureRawFrame().split("\n")[driver.renderer.root.findDescendantById(id)!.screenY];
async function request(
  driver: TuiTestDriver,
  fixture: ReturnType<typeof makeClientFixture>,
  kind: string,
  payload: Record<string, unknown>,
) {
  const activity: TuiActivity = {
    id: EventId.make("pending-request"),
    kind,
    tone: "approval",
    summary: "Needs a response",
    payload,
    turnId: null,
    createdAt: fixture.details[0]!.createdAt,
  };
  await act(async () =>
    driver.registry.set(fixture.states[0]!, {
      ...driver.registry.get(fixture.states[0]!),
      data: Option.some({
        ...fixture.details[0]!,
        activities: [activity],
        requests: requestFixture(kind, payload),
      }),
    }),
  );
  await driver.flush();
}

describe("secret requests", () => {
  const SECRET = "hunter2-very-secret";
  async function askForSecret(
    driver: TuiTestDriver,
    fixture: ReturnType<typeof makeClientFixture>,
    asked: Partial<TuiSecretRequest> = {},
  ) {
    const detail = fixture.details[0]!;
    await act(async () =>
      driver.registry.set(fixture.states[0]!, {
        ...driver.registry.get(fixture.states[0]!),
        data: Option.some({
          ...detail,
          secretRequests: [
            {
              id: TurnItemId.make("secret-1"),
              threadId: detail.id,
              label: "GitHub token",
              reason: "To open the pull request.",
              ...asked,
            },
          ],
        }),
      }),
    );
    await driver.flush();
  }

  it("takes focus, hides what is typed, and saves it", async () => {
    const { driver, fixture } = await setup();
    await askForSecret(driver, fixture);
    expect(driver.captureFrame()).toContain("△ GitHub token");
    expect(driver.captureFrame()).toContain("Stored securely, never shown to the agent");

    await driver.input.typeText(SECRET);
    await driver.flush();
    expect(driver.captureFrame()).not.toContain(SECRET);
    expect(driver.captureFrame()).toContain("•".repeat(SECRET.length));

    await act(async () => {
      await driver.input.pressKey("RETURN");
      await new Promise((resolve) => setImmediate(resolve));
    });
    await driver.flush();
    expect(fixture.secretAnswers).toEqual([
      {
        threadId: fixture.details[0]!.id,
        turnItemId: "secret-1",
        answer: { type: "save", secret: SECRET },
      },
    ]);
    expect(driver.captureFrame()).not.toContain(SECRET);
  });

  it.each([true, false])(
    "keeps capitals and symbols exactly (kitty keyboard: %s)",
    async (kitty) => {
      const { driver, fixture } = await setup(kitty);
      await askForSecret(driver, fixture);
      await driver.input.typeText("AbC-!9");
      await act(async () => {
        await driver.input.pressKey("RETURN");
        await new Promise((resolve) => setImmediate(resolve));
      });
      await driver.flush();
      expect(fixture.secretAnswers.at(-1)?.answer).toEqual({ type: "save", secret: "AbC-!9" });
    },
  );

  it("takes a paste into the masked field and never into the composer", async () => {
    const { driver, fixture } = await setup();
    await askForSecret(driver, fixture);
    await driver.input.paste(`${SECRET}\n`);
    await driver.flush();
    expect(driver.captureFrame()).toContain("•".repeat(SECRET.length));
    expect(driver.captureFrame()).not.toContain(SECRET);
    expect(driver.registry.get(fixture.client.actions.state(fixture.details[0]!.id)).draft).toBe(
      "",
    );
  });

  it("asks for a user name and a password together", async () => {
    const { driver, fixture } = await setup();
    await askForSecret(driver, fixture, {
      label: "Shop account",
      delivery: "file",
      url: "https://shop.example/login",
      fields: [
        { name: "email", label: "Email", secret: false },
        { name: "password", label: "Password" },
        { name: "code", label: "Code", optional: true },
      ],
    });
    expect(driver.captureFrame()).toContain("ctrl+o open shop.example");
    await driver.input.typeText("me@example.com");
    await driver.input.pressKey("RETURN");
    await driver.input.pressKey("RETURN");
    await driver.input.pressKey("RETURN");
    expect(fixture.secretAnswers).toEqual([]);
    await driver.input.typeText(SECRET);
    await driver.flush();
    expect(driver.captureFrame()).toContain("me@example.com");
    expect(driver.captureFrame()).toContain("•".repeat(SECRET.length));
    expect(driver.captureFrame()).not.toContain(SECRET);
    await driver.input.pressKey("TAB");
    await act(async () => {
      await driver.input.pressKey("RETURN");
      await new Promise((resolve) => setImmediate(resolve));
    });
    expect(fixture.secretAnswers.at(-1)?.answer).toEqual({
      type: "save",
      values: { email: "me@example.com", password: SECRET },
    });
  });

  it("refuses a blank save, and Ctrl+D declines", async () => {
    const { driver, fixture } = await setup();
    await askForSecret(driver, fixture);
    await driver.input.pressKey("RETURN");
    expect(fixture.secretAnswers).toEqual([]);

    await act(async () => {
      await driver.input.pressKey("d", { ctrl: true });
      await new Promise((resolve) => setImmediate(resolve));
    });
    await driver.flush();
    expect(fixture.secretAnswers).toEqual([
      {
        threadId: fixture.details[0]!.id,
        turnItemId: "secret-1",
        answer: { type: "decline" },
      },
    ]);
  });

  it("saves and declines with the mouse, and ignores Save while a value is missing", async () => {
    const { driver, fixture } = await setup();
    await askForSecret(driver, fixture);
    const click = async (id: string) => {
      const button = driver.renderer.root.findDescendantById(id)!;
      await act(async () => {
        await driver.mouse.click(button.screenX + 1, button.screenY);
        await new Promise((resolve) => setImmediate(resolve));
      });
    };
    await click("secret-save");
    expect(fixture.secretAnswers).toEqual([]);
    await driver.input.typeText("abc");
    await driver.flush();
    await click("secret-save");
    expect(fixture.secretAnswers.at(-1)?.answer).toEqual({ type: "save", secret: "abc" });

    await askForSecret(driver, fixture, { id: TurnItemId.make("secret-2") });
    await click("secret-decline");
    expect(fixture.secretAnswers.at(-1)?.answer).toEqual({ type: "decline" });
  });

  it.each([
    [96, 28],
    [50, 14],
  ])("keeps every field and the buttons in view at %sx%s", async (width, height) => {
    const { driver, fixture } = await setup();
    await act(async () => driver.resize(width, height));
    await askForSecret(driver, fixture, {
      delivery: "file",
      fields: [
        { name: "email", label: "Email", secret: false },
        { name: "password", label: "Password" },
      ],
    });
    const frame = driver.captureFrame();
    for (const text of ["Email", "Password", "Save", "Decline", "for 24 hours"])
      expect(frame).toContain(text);
  });

  it("lets Esc step away and come back with the value intact", async () => {
    const { driver, fixture } = await setup();
    await askForSecret(driver, fixture);
    await driver.input.typeText("abc");
    await driver.input.pressKey("ESCAPE");
    await driver.flush();
    expect(driver.captureFrame()).toContain("Esc: respond to the agent");
    await driver.input.pressKey("ESCAPE");
    await driver.flush();
    expect(driver.captureFrame()).toContain("•••");
    expect(driver.captureFrame()).not.toContain("••••");
  });
});

describe("conversation interaction", () => {
  it("shows a timer while the session starts before a turn is projected", async () => {
    const { driver, fixture, id } = await setup();
    const startedAt = new Date(Date.now() - 65_000).toISOString();
    await act(async () =>
      driver.registry.set(fixture.states[0]!, {
        ...driver.registry.get(fixture.states[0]!),
        data: Option.some({
          ...fixture.details[0]!,
          session: {
            threadId: id,
            status: "starting" as const,
            providerName: null,
            runtimeMode: "full-access" as const,
            activeTurnId: null,
            lastError: null,
            updatedAt: startedAt,
          },
        }),
      }),
    );
    await driver.flush();
    expect(rowOf(driver, "conversation-footer")).toMatch(/1m \d+s/);
    await driver.resize(44, 28);
    expect(rowOf(driver, "conversation-footer")).toMatch(/1m \d+s/);
  });

  it("shows live turn time until the turn completes", async () => {
    const { driver, fixture } = await setup();
    const startedAt = new Date(Date.now() - 65_000).toISOString();
    const completedAt = new Date(Date.now() - 5_000).toISOString();
    const turn = {
      turnId: TurnId.make("timed-turn"),
      state: "running" as const,
      requestedAt: startedAt,
      startedAt,
      completedAt: null,
      assistantMessageId: null,
    };
    await act(async () =>
      driver.registry.set(fixture.states[0]!, {
        ...driver.registry.get(fixture.states[0]!),
        data: Option.some({ ...fixture.details[0]!, latestTurn: turn }),
      }),
    );
    await driver.flush();
    expect(rowOf(driver, "conversation-footer")).toMatch(/esc interrupt.*1m (4|5)s/);

    await act(async () =>
      driver.registry.set(fixture.states[0]!, {
        ...driver.registry.get(fixture.states[0]!),
        data: Option.some({
          ...fixture.details[0]!,
          latestTurn: { ...turn, state: "completed" as const, completedAt },
        }),
      }),
    );
    await driver.flush();
    expect(rowOf(driver, "conversation-footer")).not.toMatch(/1m \d+s/);
  });

  it("shows the folder the thread works in below the composer", async () => {
    const { driver, fixture } = await setup();
    expect(rowOf(driver, "conversation-footer")).toContain("/workspace/alpha");
    await act(async () =>
      driver.registry.set(fixture.states[0]!, {
        ...driver.registry.get(fixture.states[0]!),
        data: Option.some({ ...fixture.details[0]!, worktreePath: "/tmp/wt" }),
      }),
    );
    await driver.flush();
    expect(rowOf(driver, "conversation-footer")).toContain("/tmp/wt");
  });

  it("expands grouped tools by mouse and shows every detail in the transcript", async () => {
    const { driver, fixture } = await setup();
    const activities: TuiActivity[] = ["first", "second", "third"].map((name) => ({
      id: EventId.make(name),
      kind: "tool.completed",
      tone: "tool",
      summary: `Read ${name}.ts`,
      payload: {
        toolName: "Read",
        input: { file_path: `${name}.ts` },
        toolCallId: name,
        status: "completed",
      },
      turnId: null,
      createdAt: fixture.details[0]!.createdAt,
    }));
    await act(async () =>
      driver.registry.set(fixture.states[0]!, {
        ...driver.registry.get(fixture.states[0]!),
        data: Option.some({ ...fixture.details[0]!, messages: [], activities }),
      }),
    );
    await driver.flush();
    expect(driver.captureFrame()).toContain("Read 3 files");
    expect(driver.captureFrame()).not.toContain("first.ts");
    const clickGroup = async () => {
      const lines = driver.captureRawFrame().split("\n");
      const y = lines.findIndex((line) => line.includes("Read 3 files"));
      expect(y).toBeGreaterThanOrEqual(0);
      await driver.mouse.click(lines[y]!.indexOf("Read 3 files"), y, MouseButtons.LEFT, {
        delayMs: 0,
      });
    };
    await clickGroup();
    expect(driver.captureFrame()).toContain("first.ts");
    await clickGroup();
    expect(driver.captureFrame()).not.toContain("first.ts");
    await driver.input.pressKey("o", { ctrl: true });
    expect(driver.captureFrame()).toContain("first.ts");
    await driver.input.pressKey("t");
    expect(driver.captureFrame()).not.toContain("first.ts");
  });

  it("shows a picture, enlarges it on click, and offers the way back to the end", async () => {
    const fixture = makeClientFixture();
    // A 1x1 PNG.
    const bytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    );
    const driver = await createTuiTestDriver(
      <AppShell client={{ ...fixture.client, loadImage: async () => bytes }} />,
      { width: 96, height: 28, kittyKeyboard: true },
    );
    drivers.add(driver);
    await driver.input.pressKey("RETURN");
    await driver.input.pressKey("RETURN");
    const detail = fixture.details[0]!;
    const filler = Array.from({ length: 60 }, (_, index) => `Line ${index}`).join("\n\n");
    await act(async () =>
      driver.registry.set(fixture.states[0]!, {
        ...driver.registry.get(fixture.states[0]!),
        data: Option.some({
          ...detail,
          activities: [],
          messages: [
            {
              ...detail.messages[0]!,
              role: "assistant" as const,
              streaming: false,
              text: `${filler}\n\n![Shot](/work/shot.png)\n\nThe end`,
            },
          ],
        }),
      }),
    );
    await act(async () => {
      await new Promise((resolve) => setImmediate(resolve));
    });
    await driver.flush();
    const find = (id: string) => driver.renderer.root.findDescendantById(id);
    expect(driver.captureFrame()).toContain("The end");
    expect(driver.captureFrame()).not.toContain("Shot");
    expect(find("scroll-to-end")).toBeUndefined();

    await driver.input.pressKey("i", { meta: true });
    expect(find("image-viewer")).toBeDefined();
    expect(driver.captureFrame()).toContain("Shot");
    await driver.input.pressKey("ESCAPE");
    expect(find("image-viewer")).toBeUndefined();

    await driver.mouse.scroll(20, 8, "up");
    await driver.flush();
    const pill = find("scroll-to-end")!;
    await driver.mouse.click(pill.screenX + 2, pill.screenY, MouseButtons.LEFT, { delayMs: 0 });
    await driver.flush();
    expect(driver.captureFrame()).toContain("The end");
    expect(find("scroll-to-end")).toBeUndefined();
  });

  it("searches output, navigates matches, and closes without changing the draft", async () => {
    const { driver, fixture, id } = await setup();
    await driver.input.typeText("saved draft");
    await driver.input.pressKey("o", { ctrl: true });
    await driver.input.pressKey("/");
    expect(driver.renderer.root.findDescendantById("thread-search-input")).toBeDefined();
    await driver.input.typeText("visible line 1");
    expect(driver.captureFrame()).toContain("1/11");
    expect(driver.captureFrame()).toContain("Visible line 1");
    expect(
      driver
        .captureSpans()
        .lines.flatMap((line) => line.spans)
        .some(
          (span) =>
            span.text === "Visible line 1" && (span.attributes & TextAttributes.INVERSE) !== 0,
        ),
    ).toBe(true);
    await driver.input.pressKey("RETURN");
    expect(driver.captureFrame()).toContain("2/11");
    await driver.input.pressKey("RETURN", { shift: true });
    expect(driver.captureFrame()).toContain("1/11");
    await driver.input.typeText("missing");
    expect(driver.captureFrame()).toContain("No matches");
    await driver.input.pressKey("ESCAPE");
    expect(driver.renderer.root.findDescendantById("thread-search-input")).toBeUndefined();
    expect(driver.registry.get(fixture.client.actions.state(id)).draft).toBe("saved draft");
    expect(fixture.commands).toHaveLength(0);
  });
  it("focuses inline questions, preserves the chat draft, and keeps answers when returning to history", async () => {
    const { driver, fixture, id } = await setup();
    await driver.input.typeText("Keep this draft");
    const requestId = RuntimeRequestId.make("inline-choice");
    await request(driver, fixture, "user-input.requested", {
      requestId,
      questions: [
        {
          id: "theme",
          header: "Theme",
          question: "Which theme?",
          multiSelect: false,
          allowCustomAnswer: false,
          options: [{ label: "Dark", value: "dark", description: "Dark theme" }],
        },
      ],
    });
    expect(driver.renderer.root.findDescendantById("conversation-history")).toBeDefined();
    expect(driver.renderer.root.findDescendantById("inline-question")).toBeDefined();
    await driver.input.pressKey("RETURN");
    expect(fixture.commands).toHaveLength(0);
    await driver.input.pressKey("ESCAPE");
    expect(driver.captureFrame()).toContain("Esc: respond to the agent");
    expect(driver.captureFrame()).toContain("Keep this draft");
    await driver.input.pressKey("ESCAPE");
    expect(driver.captureFrame()).toContain("● Dark");
    await driver.input.pressKey("RETURN");
    expect(fixture.commands).toHaveLength(1);
    expect(fixture.commands[0]).toMatchObject({
      type: "thread.user-input.respond",
      requestId,
      answers: { theme: "dark" },
    });
    expect(driver.renderer.root.findDescendantById("inline-question")).toBeUndefined();
    expect(driver.registry.get(fixture.client.actions.state(id)).draft).toBe("Keep this draft");
  });

  it("routes long pasted answers into the inline question rather than the chat draft", async () => {
    const { driver, fixture, id } = await setup();
    await driver.resize(44, 24);
    const requestId = RuntimeRequestId.make("inline-text");
    await request(driver, fixture, "user-input.requested", {
      requestId,
      questions: [
        {
          id: "details",
          header: "Details",
          question: "What should change?",
          multiSelect: false,
          allowCustomAnswer: true,
          options: [],
        },
      ],
    });
    const answer = "Detailed answer. ".repeat(20).trim();
    await driver.input.paste(answer);
    expect(driver.registry.get(fixture.client.actions.state(id)).draft).toBe("");
    await driver.input.pressKey("RETURN");
    expect(fixture.commands).toHaveLength(0);
    await driver.input.pressKey("RETURN");
    expect(fixture.commands[0]).toMatchObject({
      type: "thread.user-input.respond",
      answers: { details: answer },
    });
  });

  it("defers question focus until the active terminal is closed", async () => {
    const { driver, fixture } = await setup();
    await driver.input.pressKey("F4");
    await request(driver, fixture, "user-input.requested", {
      requestId: RuntimeRequestId.make("terminal-question"),
      questions: [
        {
          id: "choice",
          header: "Choice",
          question: "Continue?",
          multiSelect: false,
          allowCustomAnswer: false,
          options: [{ label: "Yes", value: "yes", description: "Continue" }],
        },
      ],
    });
    expect(driver.captureFrame()).toContain("term-1");
    expect(driver.renderer.root.findDescendantById("inline-question")).toBeUndefined();
    await driver.input.typeText("echo test");
    expect(fixture.terminalWrites.join("")).toContain("echo test");
    await driver.input.pressKey("\\", { ctrl: true });
    await driver.input.pressKey("ESCAPE");
    expect(driver.renderer.root.findDescendantById("inline-question")).toBeDefined();
    expect(driver.captureFrame()).toContain("Continue?");
    expect(fixture.commands).toHaveLength(0);
  });
  it.each(["kitty", "ghostty", "escape-return"])(
    "inserts a newline with Shift+Enter (%s) and sends only on Enter",
    async (input) => {
      const { driver, fixture, id } = await setup();
      await driver.input.typeText("first");
      if (input !== "kitty") {
        await act(async () => {
          driver.renderer.stdin.emit(
            "data",
            Buffer.from(input === "ghostty" ? "\x1b[13;2u" : "\x1b\r"),
          );
        });
        await driver.flush();
      } else {
        await driver.input.pressKey("RETURN", { shift: true });
      }
      await driver.input.typeText("second");
      expect(fixture.commands).toHaveLength(0);
      expect(driver.registry.get(fixture.client.actions.state(id)).draft).toBe("first\nsecond");
      await driver.input.pressKey("RETURN");
      expect(fixture.commands).toHaveLength(1);
      expect(fixture.commands[0]).toMatchObject({
        type: "thread.turn.start",
        message: { text: "first\nsecond" },
      });
    },
  );

  it.each([false, true])(
    "owns editing keys and submits multiline pasted prompts only on Enter (kitty=%s)",
    async (kittyKeyboard) => {
      const { driver, fixture, id } = await setup(kittyKeyboard);
      await driver.input.typeText("r? text");
      await driver.input.pressKey("ARROW_LEFT");
      await driver.input.typeText("!");
      await driver.input.paste("\nnext line");
      expect(fixture.commands).toHaveLength(0);
      expect(driver.captureFrame()).not.toContain("Type / to search");
      const draft = driver.registry.get(fixture.client.actions.state(id)).draft;
      expect(draft).toContain("r?");
      expect(draft).toContain("\nnext line");
      await driver.input.pressKey("RETURN");
      expect(fixture.commands).toHaveLength(1);
      expect(fixture.commands[0]).toMatchObject({
        type: "thread.turn.start",
        threadId: id,
        message: { text: draft },
      });
      expect(driver.registry.get(fixture.client.actions.state(id)).draft).toBe("");
    },
  );

  it("turns a dropped image path into a visible attachment and sends it", async () => {
    const image = {
      type: "image" as const,
      id: "dropped-image",
      name: "screen shot.png",
      mimeType: "image/png",
      sizeBytes: 4,
      dataUrl: "data:image/png;base64,iVBORw==",
    };
    const { driver, fixture, id } = await setup(true, undefined, async (path) => {
      expect(path).toBe("/tmp/screen shot.png");
      return image;
    });

    await driver.input.paste("/tmp/screen\\ shot.png");
    await driver.flush();

    expect(driver.captureFrame()).toContain("[Image #1]");
    expect(driver.registry.get(fixture.client.actions.state(id)).attachments).toEqual([image]);
    await driver.input.pressKey("RETURN");
    expect(fixture.commands[0]).toMatchObject({
      type: "thread.turn.start",
      message: { text: "", attachments: [image] },
    });
  });

  it("recognizes an image path delivered as editor input instead of a paste event", async () => {
    const image = {
      type: "image" as const,
      id: "typed-drop-image",
      name: "screen shot.png",
      mimeType: "image/png",
      sizeBytes: 4,
      dataUrl: "data:image/png;base64,iVBORw==",
    };
    const { driver, fixture, id } = await setup(true, undefined, async () => image);

    await driver.input.pressKey("RETURN");
    await driver.input.typeText("/tmp/screen\\ shot.png");
    await driver.flush();

    expect(driver.captureFrame()).toContain("[Image #1]");
    expect(driver.registry.get(fixture.client.actions.state(id))).toMatchObject({
      draft: "",
      attachments: [image],
    });
  });

  it("shows clipboard text over 200 characters as a marker but sends its full text", async () => {
    const { driver, fixture, id } = await setup();
    const paste = "long paste ".repeat(21);

    await driver.input.paste(paste);

    expect(driver.captureFrame()).toContain(`[paste ${paste.length} characters]`);
    expect(driver.registry.get(fixture.client.actions.state(id)).draft).toBe(
      `[paste ${paste.length} characters]`,
    );
    await driver.input.pressKey("RETURN");
    expect(fixture.commands[0]).toMatchObject({
      type: "thread.turn.start",
      message: { text: paste },
    });
  });

  it.each([false, true])(
    "toggles pasted dictation with Alt+V while keeping the draft and sending intact (kitty=%s)",
    async (kitty) => {
      const { driver, fixture, id } = await setup(kitty);
      const paste = "My complete dictated message is visible here. ".repeat(6);
      await driver.input.paste(paste);
      const draft = driver.registry.get(fixture.client.actions.state(id));
      expect(driver.captureFrame()).toContain("alt+v show pasted text");
      await driver.input.pressKey("v", { meta: true });
      expect(driver.captureFrame()).toContain("My complete dictated message");
      expect(driver.captureFrame()).toContain("alt+v hide pasted text");
      expect(driver.registry.get(fixture.client.actions.state(id))).toBe(draft);
      await driver.input.typeText(" and a follow-up");
      await driver.input.pressKey("v", { meta: true });
      expect(driver.captureFrame()).not.toContain("My complete dictated message");
      await driver.input.pressKey("v", { meta: true });
      await driver.input.pressKey("RETURN");
      expect(fixture.commands[0]).toMatchObject({
        type: "thread.turn.start",
        message: { text: paste + " and a follow-up" },
      });
      expect(driver.renderer.root.findDescendantById("pasted-text-preview")).toBeUndefined();
    },
  );

  it.each([false, true])(
    "expands pasted text into an editable prompt with Alt+E (kitty=%s)",
    async (kitty) => {
      const { driver, fixture, id } = await setup(kitty);
      const paste = "Dictated words 📝\n".repeat(15);
      await driver.input.pressKey("RETURN");
      await driver.input.typeText("Before: ");
      await driver.input.paste(paste);
      await driver.input.typeText(" after");
      await driver.input.pressKey("v", { meta: true });
      expect(fixture.commands).toEqual([]);
      expect(driver.registry.get(fixture.client.actions.state(id)).pastes).toHaveLength(1);
      await driver.input.pressKey("e", { meta: true });
      expect(driver.registry.get(fixture.client.actions.state(id))).toMatchObject({
        draft: `Before: ${paste} after`,
        pastes: [],
      });
      expect(driver.renderer.root.findDescendantById("pasted-text-preview")).toBeUndefined();
      // Remove the suffix and edit the end of the expanded paste itself.
      for (let i = 0; i < 7; i++) await driver.input.pressKey("BACKSPACE");
      await driver.input.typeText(" corrected");
      await driver.input.pressKey("RETURN");
      expect(fixture.commands[0]).toMatchObject({
        type: "thread.turn.start",
        message: { text: `Before: ${paste.slice(0, -1)} corrected` },
      });
    },
  );

  it("inserts a collapsed paste for editing by clicking its control", async () => {
    const { driver, fixture, id } = await setup();
    const paste = "Editable pasted words. ".repeat(12);
    await driver.input.paste(paste);
    await driver.input.pressKey("ESCAPE");
    const edit = driver.renderer.root.findDescendantById("paste-edit")!;
    await driver.mouse.click(edit.screenX + 2, edit.screenY, MouseButtons.LEFT, { delayMs: 0 });
    await driver.input.typeText("edited");
    expect(driver.registry.get(fixture.client.actions.state(id))).toMatchObject({
      draft: paste + "edited",
      pastes: [],
    });
  });

  it("also toggles pasted text by clicking the visible control", async () => {
    const { driver } = await setup();
    await driver.input.paste("Pasted words are available in the preview. ".repeat(6));
    const toggle = () => driver.renderer.root.findDescendantById("paste-visibility-toggle")!;
    await driver.mouse.click(toggle().screenX + 2, toggle().screenY, MouseButtons.LEFT, {
      delayMs: 0,
    });
    expect(driver.captureFrame()).toContain("Pasted words are available");
    await driver.mouse.click(toggle().screenX + 2, toggle().screenY, MouseButtons.LEFT, {
      delayMs: 0,
    });
    expect(driver.captureFrame()).not.toContain("Pasted words are available");
    expect(driver.captureFrame()).toContain("alt+v show pasted text");
  });

  it.each([false, true])(
    "reads every line of a wrapped paste with Page Down and Page Up (kitty=%s)",
    async (kitty) => {
      const { driver, fixture, id } = await setup(kitty);
      const paste =
        Array.from(
          { length: 30 },
          (_, i) => `Dictated line ${i}: ${"words that wrap across the preview ".repeat(4)}`,
        ).join("\n") + "\nEND OF PASTE";
      await driver.input.paste(paste);
      await driver.input.pressKey("ESCAPE");
      await driver.input.pressKey("v", { meta: true });
      const draft = driver.registry.get(fixture.client.actions.state(id));
      expect(driver.captureFrame()).toContain("Dictated line 0:");
      for (let i = 0; i < 30; i++) await driver.input.pressKey("\x1b[6~");
      expect(driver.captureFrame()).toContain("END OF PASTE");
      for (let i = 0; i < 30; i++) await driver.input.pressKey("\x1b[5~");
      expect(driver.captureFrame()).toContain("Dictated line 0:");
      expect(driver.registry.get(fixture.client.actions.state(id))).toBe(draft);
      expect(fixture.commands).toEqual([]);
    },
  );

  it("allows scrolling to the end of a long paste while preserving it for sending", async () => {
    const { driver, fixture, id } = await setup();
    const paste = Array.from({ length: 20 }, (_, i) => `Dictated line ${i}`).join("\n");
    await driver.input.paste(paste);
    await driver.input.pressKey("v", { meta: true });
    const preview = driver.renderer.root.findDescendantById(
      "pasted-text-preview",
    ) as ScrollBoxRenderable;
    expect(driver.captureFrame()).toContain("Dictated line 0");
    await driver.mouse.scroll(preview.screenX + 1, preview.screenY + 1, "down", { delayMs: 0 });
    expect(preview.scrollTop).toBeGreaterThan(0);
    for (let i = 0; i < 25; i++) {
      await driver.mouse.scroll(preview.screenX + 1, preview.screenY + 1, "down", { delayMs: 0 });
    }
    expect(driver.captureFrame()).toContain("Dictated line 19");
    expect(driver.registry.get(fixture.client.actions.state(id)).pastes[0]?.text).toBe(paste);
  });

  it.each([false, true])(
    "inserts a newline with Ctrl+J without sending (kitty=%s)",
    async (kitty) => {
      const { driver, fixture, id } = await setup(kitty);
      await driver.input.typeText("first");
      await driver.input.pressKey("j", { ctrl: true });
      await driver.input.typeText("second");
      expect(fixture.commands).toHaveLength(0);
      expect(driver.registry.get(fixture.client.actions.state(id)).draft).toBe("first\nsecond");
    },
  );

  it("shows tool calls by default and keeps reasoning chatter behind expand", async () => {
    const { driver, fixture } = await setup();
    await request(driver, fixture, "tool.completed", {
      itemType: "command_execution",
      toolCallId: "tool-1",
      status: "completed",
    });
    await driver.input.pressKey("o", { ctrl: true });
    await driver.input.pressKey("HOME");
    expect(driver.captureFrame()).toContain("Needs a response");
    await driver.input.pressKey("i");
    await driver.input.typeText("t is prompt text");
    expect(driver.registry.get(fixture.client.actions.state(fixture.details[0]!.id)).draft).toBe(
      "t is prompt text",
    );
  });

  it("keeps failed tool outcomes visible when routine activity is collapsed", async () => {
    const { driver, fixture } = await setup();
    await request(driver, fixture, "tool.completed", {
      itemType: "command_execution",
      toolCallId: "failed-tool",
      status: "failed",
    });
    await driver.input.pressKey("o", { ctrl: true });
    await driver.input.pressKey("HOME");
    expect(driver.captureFrame()).toContain("Needs a response");
  });

  it("keeps failed drafts across navigation and resize and blocks duplicate sends", async () => {
    const response = Promise.withResolvers<boolean>();
    const { driver, fixture, id } = await setup(true, () => response.promise);
    await driver.input.typeText("preserve this prompt");
    await driver.input.pressKey("RETURN");
    await driver.input.pressKey("RETURN");
    expect(fixture.commands).toHaveLength(1);
    await act(async () => {
      response.resolve(false);
      await response.promise;
    });
    await driver.flush();
    expect(driver.registry.get(fixture.client.actions.state(id)).draft).toBe(
      "preserve this prompt",
    );
    await driver.input.pressKey("b", { ctrl: true });
    await driver.input.pressKey("RETURN");
    await driver.resize(48, 24);
    expect(driver.captureFrame()).toContain("preserve this prompt");
  });

  it("submits inline approvals with one Enter and preserves the draft", async () => {
    const { driver, fixture, id } = await setup();
    await driver.input.typeText("Keep my approval draft");
    const requestId = RuntimeRequestId.make("native-approval");
    await request(driver, fixture, "approval.requested", {
      requestId,
      requestKind: "file-read",
      detail: "Read the selected file",
      options: [
        { decision: "decline", label: "Reject" },
        { decision: "acceptAlways", label: "Always allow", warning: "Only if you trust this" },
        { decision: "accept", label: "Once" },
      ],
    });
    expect(driver.renderer.root.findDescendantById("conversation-history")).toBeDefined();
    await driver.input.pressKey("TAB");
    expect(driver.captureFrame()).toContain("Esc: respond to the agent");
    expect(driver.captureFrame()).toContain("Keep my approval draft");
    expect(driver.renderer.root.findDescendantById("inline-approval")).toBeDefined();
    await driver.input.pressKey("ESCAPE");
    await driver.input.pressKey("ARROW_DOWN");
    expect(driver.captureFrame()).toContain("Only if you trust this");
    expect(fixture.commands).toHaveLength(0);
    await driver.input.pressKey("RETURN");
    expect(fixture.commands[0]).toMatchObject({
      type: "thread.approval.respond",
      requestId,
      decision: "acceptAlways",
    });
    expect(driver.renderer.root.findDescendantById("inline-approval")).toBeUndefined();
    expect(driver.registry.get(fixture.client.actions.state(id)).draft).toBe(
      "Keep my approval draft",
    );
    expect(fixture.commands).toHaveLength(1);
  });

  it("defers approval focus until the terminal closes and removes externally resolved requests", async () => {
    const { driver, fixture } = await setup();
    await driver.input.pressKey("F4");
    await request(driver, fixture, "approval.requested", {
      requestId: RuntimeRequestId.make("terminal-approval"),
      requestKind: "file-read",
      detail: "Read a file",
    });
    expect(driver.renderer.root.findDescendantById("inline-approval")).toBeUndefined();
    await driver.input.typeText("echo test");
    expect(fixture.terminalWrites.join("")).toContain("echo test");
    await driver.input.pressKey("\\", { ctrl: true });
    await driver.input.pressKey("ESCAPE");
    expect(driver.renderer.root.findDescendantById("inline-approval")).toBeDefined();
    await act(async () =>
      driver.registry.set(fixture.states[0]!, {
        ...driver.registry.get(fixture.states[0]!),
        data: Option.some({ ...fixture.details[0]!, activities: [] }),
      }),
    );
    await driver.flush();
    expect(driver.renderer.root.findDescendantById("inline-approval")).toBeUndefined();
    expect(fixture.commands).toHaveLength(0);
  });

  it("answers multiple questions with opaque option values and custom text", async () => {
    const { driver, fixture } = await setup();
    const requestId = RuntimeRequestId.make("native-questions");
    await request(driver, fixture, "user-input.requested", {
      requestId,
      questions: [
        {
          id: "ids",
          header: "Choose",
          question: "Select both",
          multiSelect: true,
          allowCustomAnswer: false,
          options: [
            { label: "First", value: " opaque-1 ", description: "First option" },
            { label: "Second", value: "opaque-2", description: "Second option" },
          ],
        },
        {
          id: "explanation",
          header: "Explain",
          question: "Explain your choice",
          multiSelect: false,
          allowCustomAnswer: true,
          options: [],
        },
      ],
    });
    expect(driver.renderer.root.findDescendantById("conversation-history")).toBeDefined();
    expect(driver.renderer.root.findDescendantById("inline-question")).toBeDefined();
    await driver.input.pressKey(" ");
    await driver.input.pressKey("ARROW_DOWN");
    await driver.input.pressKey(" ");
    await driver.input.pressKey("ARROW_DOWN");
    await driver.input.pressKey("RETURN");
    expect(driver.captureFrame()).toContain("Question 2/2");
    expect(driver.captureFrame()).toContain("Type your answer");
    await driver.input.typeText("Use both, please.");
    await driver.input.pressKey("RETURN");
    expect(fixture.commands).toHaveLength(0);
    await driver.input.pressKey("RETURN");
    expect(fixture.commands[0]).toMatchObject({
      type: "thread.user-input.respond",
      requestId,
      answers: { ids: [" opaque-1 ", "opaque-2"], explanation: "Use both, please." },
    });
  });

  it("opens a fill-in answer directly from an option question with E", async () => {
    const { driver, fixture } = await setup();
    const requestId = RuntimeRequestId.make("option-or-custom");
    await request(driver, fixture, "user-input.requested", {
      requestId,
      questions: [
        {
          id: "direction",
          header: "Direction",
          question: "Which direction?",
          multiSelect: false,
          allowCustomAnswer: true,
          options: [
            { label: "Left", value: "left", description: "Go left" },
            { label: "Right", value: "right", description: "Go right" },
          ],
        },
      ],
    });

    expect(driver.captureFrame()).toContain("Type a different answer");
    await driver.input.pressKey("e");
    await driver.input.typeText("Straight ahead");
    await driver.input.pressKey("RETURN");
    await driver.input.pressKey("RETURN");

    expect(fixture.commands[0]).toMatchObject({
      type: "thread.user-input.respond",
      requestId,
      answers: { direction: "Straight ahead" },
    });
  });

  it("offers quick replies for a numbered choice list sent as a normal assistant message", async () => {
    const { driver, fixture, id } = await setup();
    const thread = fixture.details[0]!;
    await act(async () =>
      driver.registry.set(fixture.states[0]!, {
        ...driver.registry.get(fixture.states[0]!),
        data: Option.some({
          ...thread,
          messages: [
            {
              ...thread.messages[0]!,
              text: "Which theme do you prefer?\n\n1. Dark\n2. Light\n3. System default",
            },
          ],
        }),
      }),
    );
    await driver.flush();

    expect(driver.captureFrame()).toContain("Dark  ");
    expect(driver.captureFrame()).toContain("Light  ");
    await driver.input.pressKey("RETURN");
    await driver.input.pressKey("ARROW_DOWN");
    await driver.input.pressKey("ARROW_DOWN");
    await driver.input.pressKey("RETURN");

    expect(fixture.commands[0]).toMatchObject({
      type: "thread.turn.start",
      threadId: id,
      message: { text: "Light" },
    });
  });
});
