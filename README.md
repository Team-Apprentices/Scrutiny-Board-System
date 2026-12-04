# Pre-Examination Scrutiny Board Management System
https://scrutiny-board-system-theta.vercel.app/

**Rajarata University of Sri Lanka · Department of Computing**  
**Team credit: Made by Appranties**

A Next.js 16 + Supabase PostgreSQL application starter for managing pre-examination question-paper submission, paper versions, moderation reviews, scrutiny meetings, agenda papers, board decisions and release.

> This is a university project starter. Before handling real confidential examination material, have the SQL policies and workflow tested by your lecturer / database administrator with separate Examiner, Moderator, Board Secretary, Board Member and Administrator accounts.

## 1. Requirements

- Windows 10/11
- Node.js LTS (npm is included)
- Visual Studio Code
- A Supabase project

## 2. Open and run on Windows

1. Extract the ZIP file.
2. In VS Code choose **File → Open Folder** and select the extracted `Scrutiny-Board-System` folder.
3. Open **Terminal → New Terminal**.
4. Confirm the terminal path ends with `Scrutiny-Board-System`.
5. Install dependencies:

   ```powershell
   npm.cmd install
   ```

6. Copy `.env.example` and name the copy `.env.local`.
7. Open `.env.local` and add your own Supabase Project URL and Publishable key:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_WITH_YOUR_KEY
   ```

   Get both values from your Supabase project → **Connect** → Framework → Next.js. Use the **Publishable** key, not a secret/service-role key. Do not share `.env.local` or commit it to GitHub.

8. Start the development server:

   ```powershell
   npm.cmd run dev
   ```

9. Open <http://localhost:3000>.

For a normal stop, focus the terminal and press `Ctrl + C`.

## 3. Supabase database

The current development instructions created these objects in the existing project: 19 public tables, the `private` helper functions, authentication/profile trigger, RLS policies and the `exam-papers` storage bucket.

If you followed those earlier steps, do **not** recreate or drop your tables. Instead:

1. Open Supabase → SQL Editor → New query.
2. Open `supabase/workflow_functions.sql` from this project.
3. Copy the full file into the SQL Editor and click **Run**.
4. Run `supabase/verify_setup.sql` to inspect the workflow RPCs and private storage bucket.

The workflow SQL adds these server-validated database operations:

- `submit_paper` — requires a question-paper PDF before submission.
- `assign_moderator` — only an administrator/examination officer can assign a user who has the Moderator role.
- `complete_moderation_review` — finalises the review of the assigned moderator.
- `record_scrutiny_decision` — requires the paper version to be on that meeting's agenda and the caller to be the board chairperson/secretary (or system administrator).
- `release_approved_paper` — only releases a paper already approved by the board.

The script is designed for the 19-table schema created in the preceding guided setup. It is not a clean-database bootstrap for a brand-new Supabase project. If starting with a new Supabase project, first create the tables and base policies from your database design scripts, then apply this workflow patch.

## 4. First administrator and other users

- The first administrator user is created in Supabase → **Authentication → Users**.
- The `handle_new_auth_user` trigger creates the matching `public.profiles` row.
- Assign the first `system_admin` role in the Supabase SQL Editor using the bootstrap query from your project setup.
- The administrator can assign roles to existing profiles in **Dashboard → Users & roles**.
- Create/invite additional accounts in Supabase Authentication first. Their profiles are created by the trigger; then assign an application role in the Users & roles page.

Role codes used by the app:

`system_admin`, `examination_officer`, `examiner`, `moderator`, `board_secretary`, `board_member`, `department_head`.

## 5. Main modules

- Overview dashboard and Supabase-backed counts
- User profile and role assignment
- Departments, courses and course offerings
- Examination cycles and timetable
- Scrutiny board and board-member management
- Question-paper submission with PDF upload and paper version creation
- Moderator assignment and review recommendations
- Scrutiny meetings, meeting agenda and attendance
- Final board decisions and paper release
- Audit-log viewing

All direct database operations use the signed-in Supabase user and are subject to PostgreSQL grants and RLS. The UI is not a substitute for database policies.

## 6. Common troubleshooting

### PowerShell says scripts are disabled

Use the `.cmd` executable:

```powershell
npm.cmd install
npm.cmd run dev
```

### `ENOENT package.json`

Your terminal is in the wrong directory. Run `cd` with the extracted folder path, for example:

```powershell
cd "$HOME\Documents\Scrutiny-Board-System"
```

### Supabase environment variables are missing

Check that `.env.local` is in the same folder as `package.json`, that the two variable names are exact, and restart `npm.cmd run dev` after changing it.

### Invalid login credentials

Create the account or reset its password in Supabase Authentication. The app does not have public self-registration enabled.

### Permission denied / row-level security error

Check that the signed-in user has the required role and that the relevant base RLS scripts plus `supabase/workflow_functions.sql` have been applied. Do not disable RLS as a workaround.

### Private PDF upload fails

Check that the private `exam-papers` bucket and object policies exist, the user has the Examiner role, the examination cycle is open, and the PDF is no larger than 20 MB.

## 7. Deployment

For Vercel, push this folder to a private GitHub repository, import it into Vercel, and add the same two environment variables in the Vercel project settings. Also configure Supabase Authentication's Site URL and redirect URLs for the deployed domain. Do not publish `.env.local`.

Free hosting plans have usage limits and may change; check provider terms before using the deployment for anything beyond a class prototype.

## Project credit

**Made by Appranties**

### Optional one-click Windows launcher

After creating `.env.local`, double-click `RUN-WINDOWS.bat`. It installs dependencies if needed and starts the development server. The first time, if `.env.local` does not exist, it creates the file from `.env.example` and opens it in Notepad for you to fill in.
