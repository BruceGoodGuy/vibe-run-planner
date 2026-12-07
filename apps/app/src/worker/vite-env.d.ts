// Vite thay import.meta.env.DEV bằng hằng lúc build (true khi `vite dev`, false khi build).
// Khai báo tối thiểu thay cho `vite/client` để không kéo type DOM vào Worker.
interface ImportMetaEnv {
  readonly DEV: boolean;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
