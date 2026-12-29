# EduTrace

## Frontend

From the project root run `npm.cmd --prefix frontend ci` and `npm.cmd --prefix frontend run dev`. Visit http://localhost:3000 for the interactive lesson. Sign in for the library and classroom tools. The theme switch stores your preference in this browser. The app follows the system reduced-motion setting.

For the browser regression suite, first run `npm.cmd --prefix frontend run build`, then `npm.cmd --prefix frontend run test:ui` with Chrome installed. Playwright starts a local production server on port 3194. Signed-in tests use simulated API responses.

## Past results

Open **Results** or **Dashboard → Past results**. Search by assessment or class, or select Personal or Classes. Choose an attempt to review your grade, feedback and sources, then select Download PDF. Classroom results require current enrollment. Deleting a study material also deletes its attempts.

## Phase 4 assessments

Open a PDF or video in Personal Learning, select the relevant material, then open Quiz. Set any question count to zero to omit that type. Use up to 25 questions with at most 10 written. Choose 1–10 marks per MCQ and 2–20 per written response. Practice supports unlimited time. Exams require a timer. Wait for the saved indicator before leaving a timed assessment.

In a classroom, instructors can create a draft from a lecture, publish it and review written responses under Assessments. Students open published assessments from the classroom. Results include section marks, topic accuracy, citations, feedback and a PDF download.

See [assessment verification](PROJECT_CONTEXT.md#phase-4-assessments) and [grading decisions](DECISIONS.md#d013---assessment-generation-and-grading). No new provider credentials are needed.

## Phase 3.5 local setup

Install backend dependencies with `npm.cmd --prefix backend ci`. Start Redis with `docker compose up -d redis`. Set `EDUTRACE_REDIS_URL=redis://127.0.0.1:6379` in the ignored `backend/.env.local`. Without Redis the backend uses process-local jobs and caching. Restart the backend after changing settings.

For new PDF uploads set `EDUTRACE_IMAGEKIT_URL_ENDPOINT` to your fresh `https://ik.imagekit.io/<id>` endpoint and `EDUTRACE_IMAGEKIT_PRIVATE_KEY` to the new private key in that file. Keep credentials server-side. Run `node backend/scripts/checkImageKit.js` to upload, read and delete a synthetic PDF. Missing settings block new uploads by default. For offline development explicitly set `EDUTRACE_FILE_STORAGE=local` to use `backend/.local/documents`. Existing PDFs stay in their original storage.

See [Phase 3.5 verification](PHASE.md#measurements-and-verification) and the [AI service guide](ai-service/README.md).

## Deployed Link: [View Project](https://edutrace-ai.onrender.com/)

<img src="./frontend/public/student.png" alt="Student studying a lecture" width="400">

> **Transforming YouTube videos into interactive learning experiences.**

EduTrace AI is a next-generation educational platform that leverages Artificial Intelligence to bridge the gap between passive video watching and active learning. By processing YouTube content, it generates comprehensive transcripts, summarizes complex topics, creates interactive MCQs, and provides an AI-driven doubt resolver to ensure every student masters their subjects.

---

## ✨ Key Features

### 🎥 Intelligent Video Processing
- **Auto-Transcription**: Seamlessly extract high-quality transcripts from any YouTube video.
- **Smart Summarization**: Get the gist of long lectures in seconds with AI-generated notes.

### 📝 Interactive Assessments
- **AI Quiz Generation**: Automatically generates context-aware Multiple Choice Questions based on the video transcript.
- **Instant Grading**: Get immediate feedback and performance analytics after completing tests.

### 💬 AI Doubt Resolver
- **Contextual Chat**: Ask questions directly related to the video content and get instant, accurate answers from our AI tutor.

### 🎮 Gamified Learning (Rewards System)
- **Earn Coins**: Students earn virtual currency for completing quizzes and participating in learning activities.
- **Item Store**: Exchange earned coins for exclusive rewards or platform perks.

### � Multi-Language Support
- **Hindi Language PDF Generation**: Full support for Hindi text in transcript PDFs using Noto Sans Devanagari fonts
- **Automatic Language Detection**: System automatically detects Hindi characters (Unicode range \u0900-\u097F) and applies appropriate fonts
- **Mixed Content Support**: Seamlessly handles transcripts with both Hindi and English content
- **Font Fallback**: Robust error handling with fallback to default fonts if Hindi fonts fail to load

### � College & Personal Modes
- **Personal Mode**: Track your individual progress and learning journey.
- **College Mode**: Join classrooms, participate in group tests, and collaborate with peers and instructors.

---

## 🛠️ Tech Stack

### Frontend
- **Framework**: [Next.js](https://nextjs.org/) (React 19.2.3)
- **Styling**: Vanilla CSS & Tailwind CSS
- **Animations**: [Framer Motion](https://www.framer.com/motion/) v12.36.0
- **Icons**: [Lucide React](https://lucide.dev/) v0.577.0
- **Charts**: Chart.js v4.5.1 & React-Chartjs-2 v5.3.1
- **Additional**: React Markdown, React YouTube, HTML2Canvas, Axios, js-cookie, clsx, tailwind-merge

### Backend
- **Runtime**: Node.js
- **Web Framework**: Express.js (v5.2.1)
- **Database**: MongoDB (Mongoose v9.3.0)
- **Authentication**: JWT & Bcrypt.js v3.0.3
- **PDF Generation**: PDFKit v0.17.2
- **Font Support**: @fontsource/noto-sans-devanagari v5.2.8 (Hindi language support)
- **Validation**: Express-validator v7.3.1
- **Additional**: Axios, CORS, Helmet, Morgan, FFmpeg-static, Form-data, dotenv

### AI & Automation
- **Transcript API**: SERP API for YouTube transcript extraction
- **AI workflows** use FastAPI, LangChain, LangGraph and Gemini.
- **AI Processing**: Automated quiz generation, summarization, and doubt resolution

---

## 🔌 API Endpoints

### Authentication
- `POST /api/auth/register` - User registration
- `POST /api/auth/login` - User login
- `POST /api/auth/logout` - User logout

### Video Processing
- `POST /api/transcribe` - Process YouTube video and generate transcript
- `GET /api/transcribe/:videoId` - Get transcript for a video
- `POST /api/transcribe/pdf` - Generate PDF transcript (with Hindi support)

### Quiz System
- `POST /api/quiz/generate` - Generate quiz from transcript
- `POST /api/quiz/submit` - Submit quiz attempt
- `GET /api/quiz/:quizId` - Get quiz details

### AI Chat
- `POST /api/chat` - Send message to AI tutor
- `GET /api/chat/history/:sessionId` - Get chat history

### Classroom Management
- `POST /api/classroom/create` - Create classroom
- `POST /api/classroom/join` - Join classroom
- `GET /api/classroom/:id` - Get classroom details

### Rewards System
- `GET /api/coins/balance` - Get user coin balance
- `POST /api/coins/earn` - Earn coins from activities
- `GET /api/store/items` - Get available store items
- `POST /api/store/purchase` - Purchase items with coins

---

## 🚀 Getting Started

### Prerequisites
- Node.js (v18+)
- MongoDB Atlas or Local instance
- SERP API key for YouTube transcript extraction
- Python 3.11 or Docker Compose and a Gemini API key. Start the [AI service](ai-service/README.md) before using learning features.

### Installation

1. **Clone the Repository**
   ```bash
   git clone https://github.com/Hackverse2k26/edutech-we08_ai_bytes.git
   cd EduTrace-AI
   ```

2. **Backend Setup**
   ```bash
   cd backend
   npm install
   # Configure .env.local from .env.local.example. Run npm run db in a separate backend terminal.
   npm run dev
   ```

3. **Frontend Setup**
   ```bash
   cd ../frontend
   npm install
   npm run dev
   ```

4. **Font Setup (Hindi Support)**
   - Hindi fonts (Noto Sans Devanagari) are automatically installed via npm
   - Font files are located in `node_modules/@fontsource/noto-sans-devanagari/files/`
   - No additional configuration required - fonts are registered automatically in the PDF generation system

---

## 🔐 Environment Variables

### Backend (`/backend/.env.local`)
| Variable | Description |
| :--- | :--- |
| EDUTRACE_PORT | Express port, default 5050 |
| EDUTRACE_MONGODB_URI | Fresh authenticated MongoDB URI. See local setup below. |
| EDUTRACE_JWT_SECRET | New random signing secret, at least 32 characters |
| EDUTRACE_JWT_EXPIRE | Session lifetime, default 12h |
| EDUTRACE_FRONTEND_URL | Frontend origin, default http://localhost:3000 |
| EDUTRACE_SERPAPI_KEY | Fresh SerpApi credential in the ignored backend/.env.local file |
| AI_SERVICE_URL | Internal AI endpoint, default http://127.0.0.1:8000 |
| AI_SERVICE_TOKEN | Shared service credential. Local development reads it from ai-service/.env if unset. |

### MongoDB Atlas

Set EDUTRACE_ATLAS_HOST to the hostname alone, EDUTRACE_ATLAS_USER to the database user and EDUTRACE_ATLAS_PASSWORD to its fresh, unencoded password in backend/.env.local. Restart Express after saving. The database is edutrace_v2. Run npm run db:check from backend for a read-only connection test. Leaving the password empty selects EDUTRACE_MONGODB_URI. The local launcher is independent. Switching connections does not transfer existing data. The store seed script deletes existing store items on the selected database.

### Local MongoDB

The backend reads backend/.env.local and ignores legacy backend/.env credentials. For a new checkout, copy backend/.env.local.example, generate independent random values for the development password and JWT signing key, and use mongodb://edutrace:<random-hex-password>@127.0.0.1:27018/edutrace_v2 for EDUTRACE_MONGODB_URI. Do not replace an existing password without updating the database account.

With mongod on PATH, run npm run db from backend. Keep it running while using the application. This starts a dedicated loopback-only MongoDB with authentication, an app user limited to edutrace_v2 and a separate admin credential in the ignored backend/.local folder. Preserve that folder and the ignored configuration. Run npm run db -- --check to verify startup and stop the test process instead. The store starts empty. The seed script replaces existing store items.

### YouTube transcript setup

1. [Create a SerpApi account or sign in](https://serpapi.com/users/sign_in).
2. Open [Manage API Key](https://serpapi.com/manage-api-key) and copy a fresh private key. Do not reuse the legacy project key.
3. Set EDUTRACE_SERPAPI_KEY in backend/.env.local and restart Express. The template is backend/.env.local.example. Keep the key out of the frontend, Git and chat.
4. In Personal Learning, open a video with available captions. The server uses the [YouTube Video Transcript API](https://serpapi.com/youtube-video-transcript). PDF learning and existing saved captions work without this credential.

### Frontend (`/frontend/.env.local`)
| Variable | Description |
| :--- | :--- |
| `NEXT_PUBLIC_API_URL` | Backend API URL (default: http://127.0.0.1:5050/api) |

---

## 🔄 Recent Updates

### ✅ Version 2.0 Features
- **Hindi Language Support**: Complete Devanagari script support in PDF generation
- **Multi-Language Content**: Support for mixed Hindi/English transcripts

---

## 👥 Team AI Bytes

**Hackverse 2k26**
- AI-powered educational platform built with passion for learning

---

> **🎓 EduTrace AI - Making education accessible, interactive, and intelligent.**
