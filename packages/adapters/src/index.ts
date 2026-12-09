// Cài đặt port bằng dịch vụ hoặc thư viện bên ngoài (ARCHITECTURE §2–3). Không chứa nghiệp vụ.
// Chỉ export hàm tạo adapter; composition root kiểm nó khớp port bằng `satisfies`.
export { simpleWebAuthn } from './webauthn';
