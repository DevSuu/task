import type { AiChatHistoryTurn } from "./types";
import { normalizeViText } from "./vietnam-date-parser";

export interface DetectedIntents {
  greetingOnly: boolean;
  tasks: boolean;
  askUnitTasks: boolean;
  onlyOverdue: boolean;
  onlyDueSoon: boolean;
  rooms: boolean;
  equipment: boolean;
  meetings: boolean;
  myBookings: boolean;
  notifications: boolean;
  pvcd: boolean;
  broadOverview: boolean;
}

export function detectIntents(message: string, history: AiChatHistoryTurn[] = []): DetectedIntents {
  const norm = normalizeViText(message);
  const recentContext = normalizeViText(
    history
      .slice(-2)
      .map((h) => h.content)
      .join(" ")
  );

  const askTasks =
    /\b(cong viec|viec|task|nhiem vu|den han|sap han|qua han|tre han|blocker|bi chan|hoan thanh|kpi|cho duyet|ai lam|ai phu trach|nguoi phu trach|phan cong|tien do)\b/.test(
      norm
    );

  const askEquipment =
    /\b(thiet bi|may|thi nghiem|phong lab|lab|bao tri|tap huan|chung chi|dung cu|be on nhiet|quang pho|li tam|kinh hien vi)\b/.test(
      norm
    );

  const explicitMeetingRoom =
    /\b(phong hop|hoi truong|cho ngoi|suc chua)\b/.test(norm) ||
    /\b\d{1,3}\s*(nguoi|cho|ghe)\b/.test(norm);

  const genericRoomAvailability =
    !askEquipment &&
    !askTasks &&
    (/\b(phong trong|phong nao trong|tim phong|muon phong|dat phong)\b/.test(norm) ||
      /\b(phong\s+[a-z]?\d{2,4}|p\s*\d{2,4})\b/.test(norm));

  const roomCodeAlongsideRoomQuery =
    !askEquipment &&
    /\b(phong\s+[a-z]?\d{2,4}|p\s*\d{2,4})\b/.test(norm) &&
    /\b(trong|ban|lich|gio|khung gio|chieu|sang|mai|hom nay)\b/.test(norm);

  const askRooms = explicitMeetingRoom || genericRoomAvailability || roomCodeAlongsideRoomQuery;

  const askMyBookings = /\b(lich dat may|lich su dung may|ca may cua toi|may toi da dat)\b/.test(norm);
  const askNotifications = /\b(thong bao|tin moi|chua doc)\b/.test(norm);
  const askPvcd = /\b(pvcd|pvc|phuc vu cong dong|gio chuan|tin chi|minh chung)\b/.test(norm);

  const askMeetings =
    /\b(lich hop|cuoc hop|hop giao ban|lich trinh|lich ca nhan|lich cua toi|hop gi)\b/.test(norm) ||
    (/\blich\b/.test(norm) && !askRooms && !askEquipment && !askMyBookings && !askTasks);

  const broadOverview =
    !askRooms &&
    !askEquipment &&
    !askPvcd &&
    /\b(tinh hinh chung|tong quan|bao cao tong hop|hom nay toi co gi|ngay mai toi co gi|tom tat hom nay)\b/.test(norm);

  const isGreetingWords =
    /^(xin chao|chao|chao ban|chao tro ly|alo|hi|hello|ban la ai|ban lam duoc gi|ban giup duoc gi|tro ly lam duoc gi|cam on|thank you|ok cam on)(\s+[\w]+){0,3}$/.test(
      norm
    );

  const anyDomain =
    askTasks ||
    askRooms ||
    askEquipment ||
    askMeetings ||
    askMyBookings ||
    askNotifications ||
    askPvcd ||
    broadOverview;

  if (isGreetingWords && !anyDomain) {
    return {
      greetingOnly: true,
      tasks: false,
      askUnitTasks: false,
      onlyOverdue: false,
      onlyDueSoon: false,
      rooms: false,
      equipment: false,
      meetings: false,
      myBookings: false,
      notifications: false,
      pvcd: false,
      broadOverview: false,
    };
  }

  // Short follow-ups ("còn ngày mai thì sao?", "khung giờ nào?") inherit previous turn's topic
  const isShortFollowUp = !anyDomain && norm.split(" ").length <= 10;
  const inheritRooms = isShortFollowUp && /\b(phong hop|phong \d|hoi truong|cho)\b/.test(recentContext);
  const inheritEquip = isShortFollowUp && /\b(thiet bi|may|thi nghiem|phong lab)\b/.test(recentContext);
  const inheritTasks = isShortFollowUp && /\b(cong viec|viec|qua han|sap den han)\b/.test(recentContext);
  const inheritMeetings = isShortFollowUp && /\b(lich hop|cuoc hop)\b/.test(recentContext);
  const inheritPvcd = isShortFollowUp && /\b(pvcd|gio chuan)\b/.test(recentContext);

  const resolvedAny =
    anyDomain || inheritRooms || inheritEquip || inheritTasks || inheritMeetings || inheritPvcd;

  const finalTasks = askTasks || inheritTasks || broadOverview || !resolvedAny;
  const hasOverdueWord = /\b(qua han|tre han)\b/.test(norm);
  const hasDueSoonWord = /\b(sap den han|sap han|48 gio|sap toi han)\b/.test(norm);

  const askUnitTasks =
    /\b(don vi|khoa|phong ban|bo mon|ca nhom|toan he thong|tat ca|moi nguoi|thanh vien)\b/.test(norm);

  return {
    greetingOnly: false,
    tasks: finalTasks,
    askUnitTasks,
    onlyOverdue: finalTasks && hasOverdueWord && !hasDueSoonWord,
    onlyDueSoon: finalTasks && hasDueSoonWord && !hasOverdueWord,
    rooms: askRooms || inheritRooms,
    equipment: askEquipment || inheritEquip,
    meetings: askMeetings || inheritMeetings || broadOverview || !resolvedAny,
    myBookings: askMyBookings || broadOverview,
    notifications: askNotifications || broadOverview,
    pvcd: askPvcd || inheritPvcd,
    broadOverview: broadOverview || !resolvedAny,
  };
}
