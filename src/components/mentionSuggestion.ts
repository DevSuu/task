import { ReactRenderer } from "@tiptap/react";
import tippy from "tippy.js";
import MentionList from "./MentionList";
import { normalizeSearch } from "@/lib/stringUtils";

type DirectoryPayload = {
  users: any[];
  orgs: any[];
};

/**
 * MENTION SYSTEM v3.1
 * Logic: cache mention data per editor instance, then filter locally.
 */
type MentionPoolEntry = { id: string; name: string };
type MentionPool = { users?: MentionPoolEntry[]; groups?: MentionPoolEntry[] };

export default function createSuggestion(
  allowedUserIdsRef?: React.MutableRefObject<string[] | undefined>,
  currentUserIdRef?: React.MutableRefObject<string | undefined>,
  allowedGroupIdsRef?: React.MutableRefObject<string[] | undefined>,
  taskMentionPoolRef?: React.MutableRefObject<MentionPool | undefined>
) {
  let cachedDirectory: DirectoryPayload | null = null;
  let cacheExpiresAt = 0;
  let inFlightDirectory: Promise<DirectoryPayload> | null = null;

  const loadMentionDirectory = async () => {
    const now = Date.now();
    if (cachedDirectory && now < cacheExpiresAt) {
      return cachedDirectory;
    }

    if (!inFlightDirectory) {
      inFlightDirectory = Promise.all([
        fetch("/api/users?scope=mention"),
        fetch("/api/orgs?scope=mention"),
      ])
        .then(async ([usersRes, orgsRes]) => {
          const users = usersRes.ok ? await usersRes.json() : [];
          const orgs = orgsRes.ok ? await orgsRes.json() : [];
          cachedDirectory = {
            users: Array.isArray(users) ? users : [],
            orgs: Array.isArray(orgs) ? orgs : [],
          };
          cacheExpiresAt = Date.now() + 60_000;
          return cachedDirectory;
        })
        .finally(() => {
          inFlightDirectory = null;
        });
    }

    return inFlightDirectory;
  };

  return {
    items: async ({ query }: { query: string }) => {
      const allowedRaw = allowedUserIdsRef?.current;
      const allowedGroupsRaw = allowedGroupIdsRef?.current;
      const isRestricted = Array.isArray(allowedRaw) || Array.isArray(allowedGroupsRaw);

      try {
        const { users, orgs } = await loadMentionDirectory();
        const normalizedQuery = normalizeSearch(query);

        // Merge in any task-scoped pool (creator + assignees + assigneeGroups passed from the
        // parent component). This guarantees that people already attached to the task — even if
        // they live outside the actor's mentionable org tree — show up in the @-popup.
        const pool = taskMentionPoolRef?.current;
        const dedupeById = (entries: MentionPoolEntry[]) => {
          const seen = new Set<string>();
          const out: MentionPoolEntry[] = [];
          for (const e of entries) {
            const id = String(e.id ?? "").trim();
            if (!id || seen.has(id)) continue;
            seen.add(id);
            out.push({ id, name: String(e.name ?? "").trim() });
          }
          return out;
        };
        const mergedUsers = dedupeById([...(users as MentionPoolEntry[]), ...(pool?.users || [])]);
        const mergedOrgs = dedupeById([...(orgs as MentionPoolEntry[]), ...(pool?.groups || [])]);

        if (isRestricted) {
          const allowedUserSet = new Set(allowedRaw?.map((id) => String(id).trim()) || []);
          const allowedGroupSet = new Set(allowedGroupsRaw?.map((id) => String(id).trim()) || []);

          const filteredOrgs = mergedOrgs
            .filter((org: any) => allowedGroupSet.has(String(org.id).trim()))
            .map((org: any) => ({ ...org, isGroup: true, name: `Tag ${org.name}` }));

          const filteredUsers = mergedUsers
            .filter((user: any) => allowedUserSet.has(String(user.id).trim()))
            .map((user: any) => ({ ...user, isUser: true }));

          return [...filteredOrgs, ...filteredUsers]
            .filter((item: any) => normalizeSearch(item.name).includes(normalizedQuery))
            .slice(0, 8);
        }

        const allOrgs = mergedOrgs.map((org: any) => ({ ...org, isGroup: true, name: `Tag ${org.name}` }));
        const allUsers = mergedUsers
          .filter((user: any) => user.id !== currentUserIdRef?.current)
          .map((user: any) => ({ ...user, isUser: true }));

        return [...allOrgs, ...allUsers]
          .filter((item: any) => normalizeSearch(item.name).includes(normalizedQuery))
          .slice(0, 8);
      } catch {
        return [];
      }
    },

    render: () => {
      let component: ReactRenderer<any>;
      let popup: any;

      return {
        onStart: (props: any) => {
          component = new ReactRenderer(MentionList, { props, editor: props.editor });
          if (!props.clientRect) return;
          popup = tippy("body", {
            getReferenceClientRect: props.clientRect,
            appendTo: () => document.body,
            content: component.element,
            showOnCreate: true,
            interactive: true,
            trigger: "manual",
            placement: "bottom-start",
          });
        },
        onUpdate(props: any) {
          component.updateProps(props);
          if (!props.clientRect) return;
          popup[0].setProps({ getReferenceClientRect: props.clientRect });
        },
        onKeyDown(props: any) {
          if (props.event.key === "Escape") {
            popup[0].hide();
            return true;
          }
          return component.ref?.onKeyDown(props);
        },
        onExit() {
          if (popup && popup[0]) popup[0].destroy();
          if (component) component.destroy();
        },
      };
    },
  };
}
