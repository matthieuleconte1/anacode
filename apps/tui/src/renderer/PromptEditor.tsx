import type { TextareaRenderable } from "@opentui/core";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { useRenderer } from "@opentui/react";
import { copyText } from "../platform/clipboard.ts";
import { Stack } from "../ui/primitives.tsx";
import { PromptScrollbar } from "./PromptScrollbar.tsx";
import { useThemeColor, useUi } from "../ui/context.tsx";
import { t } from "../ui/language.ts";

export interface PromptSnapshot {
  readonly text: string;
  readonly cursor: number;
}

export interface PromptEditorControl {
  readonly isAtHistoryBoundary: (direction: "backward" | "forward") => boolean;
  readonly snapshot: () => PromptSnapshot;
  /** Copies the selected text, or returns false when there is none. */
  readonly copySelection: () => boolean;
  readonly replace: (text: string, cursor: number) => void;
}

function cursorInText(editor: TextareaRenderable) {
  return editor.editBuffer.getTextRange(0, editor.cursorOffset).length;
}

function moveToTextOffset(editor: TextareaRenderable, cursor: number) {
  editor.gotoBufferEnd();
  let low = 0;
  let high = editor.cursorOffset;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (editor.editBuffer.getTextRange(0, middle).length <= cursor) low = middle;
    else high = middle - 1;
  }
  editor.cursorOffset = low;
}

export function PromptEditor({
  value,
  onChange,
  onSubmit,
  focused,
  height = 4,
  placeholder = t("Write a prompt..."),
  control,
  initialCursor,
  onSnapshot,
  onActivate,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSubmit: (value: string) => void;
  readonly focused: boolean;
  readonly height?: number;
  readonly placeholder?: string;
  readonly control?: Ref<PromptEditorControl>;
  readonly initialCursor?: number;
  readonly onSnapshot?: (snapshot: PromptSnapshot) => void;
  readonly onActivate?: () => void;
}) {
  const renderer = useRenderer();
  const { cursor } = useUi();
  const accent = useThemeColor("accent");
  const onAccent = useThemeColor("selectedText");
  const editor = useRef<TextareaRenderable | null>(null);
  const updating = useRef(false);
  const initialPosition = useRef(initialCursor);
  const initialized = useRef(false);
  const foreground = useThemeColor("text");
  const muted = useThemeColor("muted");
  const snapshot = () =>
    editor.current
      ? { text: editor.current.plainText, cursor: cursorInText(editor.current) }
      : { text: value, cursor: value.length };
  const replace = (text: string, cursor: number) => {
    const current = editor.current;
    if (!current) return;
    updating.current = true;
    try {
      current.replaceText(text);
      moveToTextOffset(current, cursor);
    } finally {
      updating.current = false;
    }
    onChange(text);
    onSnapshot?.(snapshot());
  };
  const copySelection = () => {
    const current = editor.current;
    if (!current?.hasSelection()) return false;
    copyText(renderer, current.getSelectedText());
    return true;
  };
  useImperativeHandle(control, () => ({
    snapshot,
    replace,
    copySelection,
    isAtHistoryBoundary: (direction) => {
      const current = editor.current;
      if (!current || current.hasSelection()) return false;
      const row = current.scrollY + current.visualCursor.visualRow;
      return direction === "backward"
        ? row === 0
        : cursorInText(current) === current.plainText.length;
    },
  }));
  useEffect(() => {
    const current = editor.current;
    if (!current) return;
    if (!initialized.current) {
      initialized.current = true;
      moveToTextOffset(current, initialPosition.current ?? value.length);
    } else if (current.plainText !== value) {
      current.setText(value);
      current.gotoBufferEnd();
    }
  }, [value]);
  return (
    <Stack flexDirection="row" height={height} width="100%" flexShrink={0}>
      <textarea
        ref={editor}
        id="prompt-editor"
        initialValue={value}
        height={height}
        flexBasis={0}
        flexShrink={1}
        flexGrow={1}
        minWidth={1}
        focused={focused}
        placeholder={placeholder}
        {...(foreground ? { textColor: foreground, focusedTextColor: foreground } : {})}
        {...(muted ? { placeholderColor: muted } : {})}
        {...(foreground ? { cursorColor: foreground } : {})}
        {...(accent ? { selectionBg: accent } : {})}
        {...(onAccent ? { selectionFg: onAccent } : {})}
        cursorStyle={cursor.style}
        keyBindings={[
          { name: "return", action: "submit" },
          { name: "return", shift: true, action: "newline" },
          { name: "j", ctrl: true, action: "newline" },
          { name: "linefeed", action: "newline" },
          { name: "home", action: "visual-line-home" },
          { name: "end", action: "visual-line-end" },
          { name: "home", shift: true, action: "select-visual-line-home" },
          { name: "end", shift: true, action: "select-visual-line-end" },
          { name: "home", ctrl: true, action: "buffer-home" },
          { name: "end", ctrl: true, action: "buffer-end" },
          { name: "backspace", super: true, action: "delete-to-line-start" },
          { name: "delete", super: true, action: "delete-to-line-end" },
        ]}
        onMouseDown={() => onActivate?.()}
        onKeyDown={(key) => {
          const current = editor.current;
          if (key.super && !key.ctrl && !key.option && (key.name === "c" || key.name === "x")) {
            key.preventDefault();
            key.stopPropagation();
            if (copySelection() && key.name === "x") current?.deleteChar();
            return;
          }
          if (
            key.name === "down" &&
            !key.shift &&
            !key.ctrl &&
            !key.meta &&
            !key.option &&
            current &&
            !current.hasSelection() &&
            current.scrollY + current.visualCursor.visualRow ===
              current.editorView.getTotalVirtualLineCount() - 1
          ) {
            key.preventDefault();
            key.stopPropagation();
            current.gotoBufferEnd();
            return;
          }
          if (key.repeated && (key.name === "return" || key.name === "enter")) {
            key.preventDefault();
            key.stopPropagation();
            return;
          }
          // Some terminal bindings send ESC+CR for Shift+Enter without a Shift
          // modifier. Treat that legacy sequence as a newline (also Alt+Enter).
          if (key.sequence === "\x1b\r") {
            key.preventDefault();
            key.stopPropagation();
            editor.current?.newLine();
          }
        }}
        onCursorChange={() => {
          if (!updating.current && editor.current) onSnapshot?.(snapshot());
        }}
        onContentChange={() => {
          if (!updating.current && editor.current) {
            onChange(editor.current.plainText);
            onSnapshot?.(snapshot());
          }
        }}
        onSubmit={() => {
          const text = editor.current?.plainText ?? value;
          onChange(text);
          onSubmit(text);
        }}
      />
      <PromptScrollbar editor={editor} />
    </Stack>
  );
}
