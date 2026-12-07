import SwiftUI
import UIKit

final class ImageMemoryCache {
    static let shared = ImageMemoryCache()
    private let cache: NSCache<NSString, UIImage> = {
        let c = NSCache<NSString, UIImage>()
        c.countLimit = 80
        return c
    }()

    func image(for key: String) -> UIImage? {
        cache.object(forKey: key as NSString)
    }

    func store(_ image: UIImage, for key: String) {
        cache.setObject(image, forKey: key as NSString)
    }
}

struct CachedAsyncImage: View {
    let urlPath: String?
    let baseURL: String
    var contentMode: ContentMode = .fill

    @State private var loadedImage: UIImage?
    @State private var didFail = false

    private var resolvedURL: URL? {
        guard let path = urlPath, !path.isEmpty else { return nil }
        if path.hasPrefix("http://") || path.hasPrefix("https://") {
            return URL(string: path)
        }
        let cleanBase = baseURL.hasSuffix("/") ? String(baseURL.dropLast()) : baseURL
        let cleanPath = path.hasPrefix("/") ? path : "/\(path)"
        return URL(string: "\(cleanBase)\(cleanPath)")
    }

    var body: some View {
        ZStack {
            if let img = loadedImage {
                Image(uiImage: img)
                    .resizable()
                    .aspectRatio(contentMode: contentMode)
            } else if didFail || resolvedURL == nil {
                ZStack {
                    AppTheme.surfaceElevated
                    Image(systemName: "cpu.fill")
                        .font(.title2)
                        .foregroundColor(AppTheme.info.opacity(0.7))
                }
            } else {
                ZStack {
                    AppTheme.surfaceElevated
                    ProgressView()
                        .tint(AppTheme.primary)
                }
            }
        }
        .task(id: resolvedURL?.absoluteString ?? "none") {
            await fetchImage()
        }
    }

    @MainActor
    private func fetchImage() async {
        guard let url = resolvedURL else {
            didFail = true
            return
        }
        let cacheKey = url.absoluteString
        if let cached = ImageMemoryCache.shared.image(for: cacheKey) {
            self.loadedImage = cached
            return
        }

        var request = URLRequest(url: url)
        request.cachePolicy = .returnCacheDataElseLoad
        request.timeoutInterval = 15

        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
                didFail = true
                return
            }
            if let img = UIImage(data: data) {
                ImageMemoryCache.shared.store(img, for: cacheKey)
                self.loadedImage = img
            } else {
                didFail = true
            }
        } catch {
            didFail = true
        }
    }
}
