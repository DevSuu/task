# Project Handover Document: Enterprise Task & Scheduling Manager

## 1. Project Overview
This project is a high-fidelity, custom-built Task and Meeting Scheduling Manager designed for enterprise use. It operates on a tiered access matrix (Admin, Manager, User) and features a stunning, dynamic user interface built entirely with custom CSS and React inline styling, avoiding heavy UI libraries to maintain absolute control over the aesthetics and performance.

### **Tech Stack**
- **Frontend/Backend**: Next.js 15 (App Router), React, TypeScript.
- **Database**: SQLite (via Prisma ORM).
- **Styling**: CSS Modules + Dynamic Inline Styles.
- **Authentication**: Custom session-based token system.

---

## 2. Main Concepts & Architecture
### **The Tiered Privacy Matrix**
The application enforces strict data visibility rules:
- **Admins**: Have global read access to all user schedules, meeting rooms, and tasks.
- **Managers**: Can view the schedules of users within their designated department/groups.
- **Standard Users**: Can only view their personal schedules and tasks.

### **The Workspace Calendar**
A highly customized, Outlook/Apple-style calendar system offering:
- **Month, Week, and Day Views**.
- **Dynamic Event Scaling**: Meeting blocks visually stretch across the calendar grid corresponding to their precise duration (e.g., a 1.5-hour meeting spans 1.5 grid cells).
- **Dual Badging**: Days clearly display separate indicators for the number of Tasks (Orange) and Meetings (Green).

### **Kanban & Action Items**
A robust task management system featuring an **Objective Urgency Heatmap**:
- Tasks dynamically change color based on the percentage of time elapsed between their creation and deadline.
- **Scale**: Emerald Green (< 50% elapsed) -> Lime Green -> Yellow -> Orange -> Red (100% elapsed/Overdue).
- Custom icons for statuses (🚀 for early completion, 🔥 for late completion, 🛑 for blocked).

---

## 3. Conversation & Development History Summary
Over the course of our sessions, we transformed a basic template into a highly polished, production-ready application. Key milestones include:
1. **Admin Visibility Overhaul**: Fixed critical API restrictions that prevented Admins from seeing all room reservations.
2. **Mobile UI Rescue**: Resolved layout breaking bugs and NaN state crashes on mobile devices, ensuring full responsiveness.
3. **Visual Fidelity Upgrades**: Shifted the Meeting Room board from static, rigid squares to a dynamic, absolute-positioned timeline.
4. **Color Psychology Implementation**: Meticulously designed the UI color scheme to eliminate confusion (e.g., separating Overdue Task colors from Meeting colors) and implemented the time-normalized Kanban heat-map.

---

## 4. How to Transfer and Run This Software
Because this application uses SQLite, **your entire database (all users, tasks, meetings, and configurations) is stored locally in a single file (`prisma/dev.db`)**. 

To transfer the software:
1. Copy the provided `.zip` archive to your new machine or storage drive.
2. Extract the archive.
3. Open a terminal in the extracted folder.
4. Run `npm install` to download the required Node.js dependencies.
5. Run `npm run dev` to start the application.
6. Your application will boot up on `http://localhost:3000` with all of your data exactly as you left it.
