"use client";

import { useSession } from "next-auth/react";
import { useMemo, useEffect, useRef } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Mention from "@tiptap/extension-mention";
import createSuggestion from "./mentionSuggestion";
import styles from "./richtext.module.css";

type MentionPoolEntry = { id: string; name: string };
interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  readOnly?: boolean;
  allowedUserIds?: string[];
  allowedGroupIds?: string[];
  /** Pool of users/groups already attached to the parent task. Merged into the @-mention
   *  suggestion list so cross-org assignees show up regardless of the actor's directory. */
  taskMentionPool?: { users?: MentionPoolEntry[]; groups?: MentionPoolEntry[] };
  hideToolbar?: boolean;
  onSubmit?: () => void;
}

export default function RichTextEditor({ value, onChange, placeholder, readOnly = false, allowedUserIds, allowedGroupIds, taskMentionPool, hideToolbar = false, onSubmit }: RichTextEditorProps) {
  const { data: session } = useSession();
  const currentUserId = session?.user?.id;
  const allowedRef = useRef(allowedUserIds);
  const allowedGroupsRef = useRef(allowedGroupIds);
  const taskPoolRef = useRef(taskMentionPool);
  const userIdRef = useRef(currentUserId);
  const submitRef = useRef(onSubmit);
  const onChangeRef = useRef(onChange);
  const changeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  useEffect(() => {
    allowedRef.current = allowedUserIds;
    allowedGroupsRef.current = allowedGroupIds;
    taskPoolRef.current = taskMentionPool;
  }, [allowedUserIds, allowedGroupIds, taskMentionPool]);
  
  useEffect(() => {
    userIdRef.current = currentUserId;
  }, [currentUserId]);

  useEffect(() => {
    submitRef.current = onSubmit;
  }, [onSubmit]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const suggestion = useMemo(() => createSuggestion(allowedRef, userIdRef, allowedGroupsRef, taskPoolRef), []);

  const flushPendingChange = (nextValue: string) => {
    if (changeTimeoutRef.current) {
      clearTimeout(changeTimeoutRef.current);
      changeTimeoutRef.current = null;
    }
    onChangeRef.current(nextValue);
  };

  const editor = useEditor({
    extensions: [
      StarterKit,
      Mention.configure({
        HTMLAttributes: {
          class: styles.mentionBadge,
        },
        suggestion,
      })
    ],
    content: value,
    editable: !readOnly,
    immediatelyRender: false,
    onUpdate: ({ editor }) => {
      const nextValue = editor.getHTML();
      if (changeTimeoutRef.current) {
        clearTimeout(changeTimeoutRef.current);
      }
      changeTimeoutRef.current = setTimeout(() => {
        changeTimeoutRef.current = null;
        onChangeRef.current(nextValue);
      }, 120);
    },
    onBlur: ({ editor }) => {
      flushPendingChange(editor.getHTML());
    },
    editorProps: {
      handleKeyDown: (view, event) => {
        if (event.key === 'Enter' && !event.shiftKey) {
          // If the mention popup is open, it might consume it first, but just in case
          if (submitRef.current) {
            event.preventDefault();
            submitRef.current();
            return true;
          }
        }
        return false;
      }
    }
  });

  useEffect(() => {
    if (editor && editor.isEditable === readOnly) {
      editor.setEditable(!readOnly);
    }
  }, [readOnly, editor]);

  useEffect(() => {
    return () => {
      if (changeTimeoutRef.current) {
        clearTimeout(changeTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (editor && (value === "" || value === "<p></p>")) {
      if (editor.getHTML() !== "<p></p>" && editor.getText().trim() !== "") {
        editor.commands.setContent("");
      }
    }
  }, [value, editor]);

  if (!editor) {
    return null;
  }

  return (
    <div className={`${styles.editorWrapper} ${readOnly ? styles.readOnly : ''} ${hideToolbar ? styles.singleLine : ''}`}>
      {!readOnly && !hideToolbar && (
        <div className={styles.toolbar}>
          <button
            type="button"
            onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleBold().run(); }}
            className={editor.isActive('bold') ? styles.active : ''}
          >
            B
          </button>
          <button
            type="button"
            onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleItalic().run(); }}
            className={editor.isActive('italic') ? styles.active : ''}
          >
            I
          </button>
          <button
            type="button"
            onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleBulletList().run(); }}
            className={editor.isActive('bulletList') ? styles.active : ''}
          >
            • List
          </button>
        </div>
      )}
      <EditorContent editor={editor} className={styles.content} />
    </div>
  );
}
