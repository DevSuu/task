import Foundation

enum APIError: LocalizedError {
    case invalidURL
    case unauthorized
    case serverError(String)
    case decodingError(String)
    case networkError(String)

    var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "Địa chỉ máy chủ không hợp lệ."
        case .unauthorized:
            return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
        case .serverError(let msg):
            return msg
        case .decodingError(let msg):
            return "Lỗi xử lý dữ liệu: \(msg)"
        case .networkError(let msg):
            return "Lỗi kết nối mạng: \(msg)"
        }
    }
}

private struct ErrorEnvelope: Decodable {
    let error: String?
    let message: String?
}

final class APIClient {
    static let shared = APIClient()

    private let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.httpCookieStorage = nil
        config.timeoutIntervalForRequest = 25
        config.timeoutIntervalForResource = 45
        return URLSession(configuration: config)
    }()

    private init() {}

    func request<T: Decodable>(
        _ path: String,
        method: String = "GET",
        baseURL: String,
        token: String?,
        timeout: TimeInterval? = nil
    ) async throws -> T {
        try await performRequest(
            path,
            method: method,
            bodyData: nil,
            baseURL: baseURL,
            token: token,
            timeout: timeout
        )
    }

    func request<T: Decodable, B: Encodable>(
        _ path: String,
        method: String = "POST",
        body: B,
        baseURL: String,
        token: String?,
        timeout: TimeInterval? = nil
    ) async throws -> T {
        let encoded = try JSONEncoder().encode(body)
        return try await performRequest(
            path,
            method: method,
            bodyData: encoded,
            baseURL: baseURL,
            token: token,
            timeout: timeout
        )
    }

    func send(
        _ path: String,
        method: String = "POST",
        baseURL: String,
        token: String?
    ) async throws {
        let _: EmptyResponse = try await performRequest(
            path,
            method: method,
            bodyData: nil,
            baseURL: baseURL,
            token: token
        )
    }

    func send<B: Encodable>(
        _ path: String,
        method: String = "POST",
        body: B,
        baseURL: String,
        token: String?
    ) async throws {
        let encoded = try JSONEncoder().encode(body)
        let _: EmptyResponse = try await performRequest(
            path,
            method: method,
            bodyData: encoded,
            baseURL: baseURL,
            token: token
        )
    }

    func uploadMultipart<T: Decodable>(
        _ path: String,
        fields: [String: String],
        files: [(field: String, fileName: String, mimeType: String, data: Data)],
        baseURL: String,
        token: String?
    ) async throws -> T {
        let boundary = "UTTSmartBoundary-\(UUID().uuidString)"
        var body = Data()
        for (key, value) in fields {
            body.append("--\(boundary)\r\n".data(using: .utf8)!)
            body.append("Content-Disposition: form-data; name=\"\(key)\"\r\n\r\n".data(using: .utf8)!)
            body.append("\(value)\r\n".data(using: .utf8)!)
        }
        for item in files {
            body.append("--\(boundary)\r\n".data(using: .utf8)!)
            body.append("Content-Disposition: form-data; name=\"\(item.field)\"; filename=\"\(item.fileName)\"\r\n".data(using: .utf8)!)
            body.append("Content-Type: \(item.mimeType)\r\n\r\n".data(using: .utf8)!)
            body.append(item.data)
            body.append("\r\n".data(using: .utf8)!)
        }
        body.append("--\(boundary)--\r\n".data(using: .utf8)!)

        return try await performRequest(
            path,
            method: "POST",
            bodyData: body,
            contentType: "multipart/form-data; boundary=\(boundary)",
            baseURL: baseURL,
            token: token
        )
    }

    private func performRequest<T: Decodable>(
        _ path: String,
        method: String,
        bodyData: Data?,
        contentType: String = "application/json",
        baseURL: String,
        token: String?,
        timeout: TimeInterval? = nil
    ) async throws -> T {
        let cleanBase = baseURL.hasSuffix("/") ? String(baseURL.dropLast()) : baseURL
        let cleanPath = path.hasPrefix("/") ? path : "/\(path)"
        guard let url = URL(string: "\(cleanBase)\(cleanPath)") else {
            throw APIError.invalidURL
        }

        var req = URLRequest(url: url)
        if let timeout = timeout {
            req.timeoutInterval = timeout
        }
        req.httpMethod = method
        req.httpShouldHandleCookies = false
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue(cleanBase, forHTTPHeaderField: "Origin")

        if let token = token, !token.isEmpty {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            req.setValue(
                "__Secure-next-auth.session-token=\(token); next-auth.session-token=\(token)",
                forHTTPHeaderField: "Cookie"
            )
        }

        if let bodyData = bodyData {
            req.setValue(contentType, forHTTPHeaderField: "Content-Type")
            req.httpBody = bodyData
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: req)
        } catch {
            throw APIError.networkError(error.localizedDescription)
        }

        guard let http = response as? HTTPURLResponse else {
            throw APIError.networkError("Phản hồi máy chủ không hợp lệ.")
        }

        if http.statusCode == 401 {
            if let envelope = try? JSONDecoder().decode(ErrorEnvelope.self, from: data),
               let msg = envelope.error ?? envelope.message {
                throw APIError.serverError(msg)
            }
            throw APIError.unauthorized
        }

        if !(200...299).contains(http.statusCode) {
            if let envelope = try? JSONDecoder().decode(ErrorEnvelope.self, from: data),
               let msg = envelope.error ?? envelope.message {
                throw APIError.serverError(msg)
            }
            throw APIError.serverError("Máy chủ trả về lỗi HTTP \(http.statusCode).")
        }

        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw APIError.decodingError(error.localizedDescription)
        }
    }
}

struct EmptyResponse: Decodable {
    init() {}
    init(from decoder: Decoder) throws {}
}
