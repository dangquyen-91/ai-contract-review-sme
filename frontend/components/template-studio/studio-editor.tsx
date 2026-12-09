"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { Plus } from "lucide-react";
import type { StudioDocument, StudioSelection } from "@/types/template-studio";
import type { ContractTemplate } from "@/types/contract-drafts";
import { studioInput } from "@/lib/contract-drafts/studio-document";
import {
  StudioFieldsContext,
  TemplateFieldExtension,
  TemplateItemsExtension,
  StudioBlockIdentity,
  StudioPageBreak,
  updateStudioFields,
} from "./editor-extensions";
import { StudioToolbar } from "./studio-toolbar";
import { StudioFieldDialog } from "./studio-field-dialog";
import styles from "@/styles/template-studio.module.css";

export function StudioEditor({
  document,
  epoch,
  template,
  disabled,
  onChange,
  onSelection,
  requestedField,
  onFieldHandled,
  input,
  unplaced,
  onSaveInput,
}: {
  document: StudioDocument;
  epoch: number;
  template: ContractTemplate;
  disabled: boolean;
  onChange: (value: StudioDocument) => void;
  onSelection: (value: StudioSelection) => void;
  requestedField: string | null;
  onFieldHandled: () => void;
  /** Values of the template fields, including those with no place in the text. */
  input: Record<string, string>;
  /** For an uploaded text: whether a field has no place in it yet. */
  unplaced?: (key: string) => boolean;
  onSaveInput: (key: string, value: string) => void;
}) {
  const [fieldKey, setFieldKey] = useState<string | null>(null);
  // Whether the user has put the cursor in the text: an unplaced field is inserted there.
  const [cursorSet, setCursorSet] = useState(false);
  const changeRef = useRef(onChange);
  const selectionRef = useRef(onSelection);
  const [initial] = useState(document);
  const appliedEpoch = useRef(epoch);
  useEffect(() => {
    changeRef.current = onChange;
    selectionRef.current = onSelection;
  }, [onChange, onSelection]);
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        code: false,
        codeBlock: false,
        link: false,
        blockquote: false,
        horizontalRule: false,
      }),
      TableKit.configure({ table: { resizable: false } }),
      TextAlign.configure({ types: ["paragraph", "heading"] }),
      TemplateFieldExtension,
      TemplateItemsExtension,
      StudioBlockIdentity,
      StudioPageBreak,
    ],
    content: initial,
    editable: !disabled,
    editorProps: {
      attributes: {
        class: styles.document,
        "aria-label": "Nội dung hợp đồng",
        spellcheck: "false",
      },
    },
    onFocus: () => setCursorSet(true),
    onUpdate: ({ editor }) =>
      changeRef.current(editor.getJSON() as StudioDocument),
    onSelectionUpdate: ({ editor }) => {
      const { from, to, empty } = editor.state.selection;
      if (empty) {
        selectionRef.current({ blockIds: [], text: "" });
        return;
      }
      const ids = new Set<string>();
      editor.state.doc.forEach((node, offset) => {
        if (offset < to && offset + node.nodeSize > from && node.attrs.blockId)
          ids.add(node.attrs.blockId);
      });
      selectionRef.current({
        blockIds: [...ids].slice(0, 20),
        text: editor.state.doc.textBetween(from, to, " ").slice(0, 400),
      });
    },
  });
  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);
  useEffect(() => {
    if (!editor || appliedEpoch.current === epoch) return;
    // The fields are React node views, which Tiptap renders with flushSync; React refuses that
    // while it is still committing, so the new text is applied right after the commit instead.
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || editor.isDestroyed || appliedEpoch.current === epoch) return;
      editor.commands.setContent(document, { emitUpdate: false });
      appliedEpoch.current = epoch;
    });
    return () => {
      cancelled = true;
    };
  }, [editor, document, epoch]);
  const context = useMemo(
    () => ({ template, readOnly: disabled, onEdit: setFieldKey }),
    [template, disabled],
  );
  const field = template.fields.find(
    (item) => item.key === (requestedField ?? fieldKey),
  );
  const values = editor
    ? studioInput(editor.getJSON() as StudioDocument)
    : studioInput(document);
  return (
    <StudioFieldsContext.Provider value={context}>
      <StudioToolbar editor={editor} disabled={disabled} />
      <div className={styles.canvas}>
        <div className={styles.paper}>
          <EditorContent editor={editor} />
          {!disabled && (
            <button
              type="button"
              className={styles.addAppendix}
              onClick={() => {
                if (!editor) return;
                const count =
                  editor
                    .getJSON()
                    .content?.filter(
                      (node) => node.type === "heading" && node.attrs?.appendix,
                    ).length ?? 0;
                editor
                  .chain()
                  .focus("end")
                  .insertContentAt(editor.state.doc.content.size, [
                    { type: "pageBreak" },
                    {
                      type: "heading",
                      attrs: { level: 2, appendix: true },
                      content: [{ type: "text", text: `PHỤ LỤC ${count + 1}` }],
                    },
                    { type: "paragraph", attrs: { placeholder: "appendix" } },
                  ])
                  .focus("end")
                  .run();
              }}
            >
              <Plus size={18} />
              Thêm phụ lục
            </button>
          )}
        </div>
      </div>
      {field && !disabled && (
        <StudioFieldDialog
          key={field.key}
          field={field}
          value={values[field.key] ?? input[field.key] ?? ""}
          unplaced={Boolean(unplaced?.(field.key))}
          canInsert={cursorSet}
          onClose={() => {
            setFieldKey(null);
            onFieldHandled();
          }}
          onSave={(value) => {
            if (unplaced?.(field.key)) onSaveInput(field.key, value);
            else if (editor) updateStudioFields(editor, { [field.key]: value });
            setFieldKey(null);
            onFieldHandled();
          }}
          onInsert={(value) => {
            // Puts the field at the cursor, or in place of the selected words.
            if (editor) updateStudioFields(editor, { [field.key]: value });
            setFieldKey(null);
            onFieldHandled();
          }}
        />
      )}
    </StudioFieldsContext.Provider>
  );
}
