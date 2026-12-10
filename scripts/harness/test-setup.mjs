// T48: lớp phòng thứ hai cho project `scripts`. Worker vitest bỏ GIT_* khỏi chính process.env,
// để cả lời gọi git chạy ngay trong tiến trình test (vd. checkBinarySize) không trỏ vào repo thật
// khi vitest được gọi từ hook git.
import { stripGitEnv } from './git-env.mjs';

stripGitEnv();
