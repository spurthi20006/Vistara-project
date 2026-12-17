package com.vistara.storage;

import com.vistara.common.exception.BadRequestException;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Validates uploaded files for size, MIME type, executable rejection, magic-byte signatures,
 * and safe storage path formatting.
 */
public final class FileValidationUtil {

    private static final Set<String> EXECUTABLE_EXTENSIONS = Set.of(
            "exe", "dll", "bat", "cmd", "sh", "ps1", "msi", "jar", "js", "mjs",
            "vbs", "scr", "com", "pif", "app", "dmg", "deb", "rpm", "php", "py", "rb"
    );

    private static final Map<String, String> MIME_TO_EXTENSION = Map.ofEntries(
            Map.entry("image/jpeg", "jpg"),
            Map.entry("image/png", "png"),
            Map.entry("image/webp", "webp"),
            Map.entry("image/gif", "gif"),
            Map.entry("video/mp4", "mp4"),
            Map.entry("video/webm", "webm"),
            Map.entry("video/quicktime", "mov"),
            Map.entry("application/pdf", "pdf"),
            Map.entry("text/plain", "txt"),
            Map.entry("application/zip", "zip"),
            Map.entry("application/msword", "doc"),
            Map.entry("application/vnd.ms-powerpoint", "ppt"),
            Map.entry("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"),
            Map.entry("application/vnd.openxmlformats-officedocument.presentationml.presentation", "pptx")
    );

    private FileValidationUtil() {
    }

    public record ValidatedFile(
            byte[] bytes,
            String mimeType,
            String extension,
            String sanitizedOriginalName,
            long sizeBytes
    ) {
    }

    public static ValidatedFile validateUpload(MultipartFile file, StorageAssetCategory category) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("EMPTY_FILE", "Please select a non-empty file to upload.");
        }
        if (category == null) {
            throw new BadRequestException("CATEGORY_REQUIRED", "Upload asset category is required.");
        }

        long size = file.getSize();
        if (size <= 0) {
            throw new BadRequestException("EMPTY_FILE", "Uploaded file is empty.");
        }
        if (size > category.getMaxSizeBytes()) {
            long maxMb = category.getMaxSizeBytes() / (1024 * 1024);
            throw new BadRequestException(
                    "FILE_TOO_LARGE",
                    "File exceeds maximum allowed size of " + maxMb + " MB for " + category.name() + "."
            );
        }

        String sanitizedName = sanitizeOriginalFileName(file.getOriginalFilename());
        rejectExecutableExtension(sanitizedName);

        String mimeType = normalizeMimeType(file.getContentType());
        if (!category.getAllowedMimeTypes().contains(mimeType)) {
            throw new BadRequestException(
                    "UNSUPPORTED_FILE_TYPE",
                    "File type '" + (mimeType.isEmpty() ? "unknown" : mimeType) + "' is not allowed for " + category.name() + "."
            );
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw new BadRequestException("FILE_READ_ERROR", "Unable to read uploaded file bytes.");
        }

        if (bytes.length == 0) {
            throw new BadRequestException("EMPTY_FILE", "Uploaded file contains no data.");
        }
        if (bytes.length > category.getMaxSizeBytes()) {
            long maxMb = category.getMaxSizeBytes() / (1024 * 1024);
            throw new BadRequestException(
                    "FILE_TOO_LARGE",
                    "File exceeds maximum allowed size of " + maxMb + " MB for " + category.name() + "."
            );
        }

        rejectExecutableMagicBytes(bytes);
        if (!matchesMagicBytes(bytes, mimeType)) {
            throw new BadRequestException(
                    "INVALID_FILE_SIGNATURE",
                    "File content signature does not match declared MIME type '" + mimeType + "'."
            );
        }

        String extension = MIME_TO_EXTENSION.get(mimeType);
        if (extension == null) {
            throw new BadRequestException("UNSUPPORTED_FILE_TYPE", "Unsupported MIME type: " + mimeType);
        }

        return new ValidatedFile(bytes, mimeType, extension, sanitizedName, bytes.length);
    }

    public static String normalizeAndValidateStoragePath(String rawPath) {
        if (!StringUtils.hasText(rawPath)) {
            throw new BadRequestException("INVALID_STORAGE_PATH", "Storage path is required.");
        }
        String trimmed = rawPath.trim();
        if (trimmed.startsWith("/")
                || trimmed.contains("\\")
                || trimmed.contains("..")
                || trimmed.contains("//")
                || trimmed.chars().anyMatch(ch -> ch < 32 || ch == 127)) {
            throw new BadRequestException("INVALID_STORAGE_PATH", "Storage path contains invalid or unsafe characters.");
        }
        List<String> segments = List.of(trimmed.split("/"));
        if (segments.size() < 3 || segments.stream().anyMatch(s -> s.isBlank() || ".".equals(s) || "..".equals(s))) {
            throw new BadRequestException("INVALID_STORAGE_PATH", "Storage path format is invalid.");
        }
        return trimmed;
    }

    public static UUID extractOwnerUserIdFromPath(String normalizedPath) {
        String[] parts = normalizedPath.split("/");
        if (parts.length < 3) {
            throw new BadRequestException("INVALID_STORAGE_PATH", "Storage path is missing owner segment.");
        }
        try {
            return UUID.fromString(parts[1]);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("INVALID_STORAGE_PATH", "Storage path owner segment is not a valid user ID.");
        }
    }

    private static String normalizeMimeType(String rawContentType) {
        if (!StringUtils.hasText(rawContentType)) {
            return "";
        }
        String lower = rawContentType.trim().toLowerCase(Locale.ROOT);
        int semicolon = lower.indexOf(';');
        if (semicolon >= 0) {
            lower = lower.substring(0, semicolon).trim();
        }
        return switch (lower) {
            case "image/jpg" -> "image/jpeg";
            case "application/x-pdf" -> "application/pdf";
            default -> lower;
        };
    }

    private static String sanitizeOriginalFileName(String originalFilename) {
        if (!StringUtils.hasText(originalFilename)) {
            return "file";
        }
        String base = originalFilename.replace('\\', '/');
        int lastSlash = base.lastIndexOf('/');
        if (lastSlash >= 0) {
            base = base.substring(lastSlash + 1);
        }
        base = base.replaceAll("[\\r\\n\\t\\p{Cntrl}]", "").trim();
        return base.isEmpty() ? "file" : (base.length() > 200 ? base.substring(0, 200) : base);
    }

    private static void rejectExecutableExtension(String fileName) {
        int dot = fileName.lastIndexOf('.');
        if (dot >= 0 && dot < fileName.length() - 1) {
            String ext = fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
            if (EXECUTABLE_EXTENSIONS.contains(ext)) {
                throw new BadRequestException("UNSUPPORTED_FILE_TYPE", "Executable or script files are not permitted.");
            }
        }
    }

    private static void rejectExecutableMagicBytes(byte[] bytes) {
        // PE/COFF (MZ), ELF, Mach-O, Shebang (#!)
        if (bytes.length >= 2 && bytes[0] == 0x4D && bytes[1] == 0x5A) {
            throw new BadRequestException("INVALID_FILE_SIGNATURE", "Executable files are not permitted.");
        }
        if (bytes.length >= 4 && bytes[0] == 0x7F && bytes[1] == 0x45 && bytes[2] == 0x4C && bytes[3] == 0x46) {
            throw new BadRequestException("INVALID_FILE_SIGNATURE", "Executable files are not permitted.");
        }
        if (bytes.length >= 2 && bytes[0] == 0x23 && bytes[1] == 0x21) {
            throw new BadRequestException("INVALID_FILE_SIGNATURE", "Script files are not permitted.");
        }
        if (bytes.length >= 4) {
            int magic = ((bytes[0] & 0xFF) << 24)
                    | ((bytes[1] & 0xFF) << 16)
                    | ((bytes[2] & 0xFF) << 8)
                    | (bytes[3] & 0xFF);
            if (magic == 0xCAFEBABE || magic == 0xFEEDFACE || magic == 0xFEEDFACF
                    || magic == 0xCEFAEDFE || magic == 0xCFFAEDFE) {
                throw new BadRequestException("INVALID_FILE_SIGNATURE", "Executable files are not permitted.");
            }
        }
    }

    private static boolean matchesMagicBytes(byte[] b, String mimeType) {
        return switch (mimeType) {
            case "image/jpeg" -> b.length >= 3
                    && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF;
            case "image/png" -> b.length >= 8
                    && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G'
                    && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A;
            case "image/webp" -> b.length >= 12
                    && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                    && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P';
            case "image/gif" -> b.length >= 6
                    && new String(b, 0, 6, StandardCharsets.US_ASCII).matches("GIF8[79]a");
            case "application/pdf" -> b.length >= 5
                    && b[0] == '%' && b[1] == 'P' && b[2] == 'D' && b[3] == 'F' && b[4] == '-';
            case "video/mp4", "video/quicktime" -> b.length >= 8
                    && b[4] == 'f' && b[5] == 't' && b[6] == 'y' && b[7] == 'p';
            case "video/webm" -> b.length >= 4
                    && (b[0] & 0xFF) == 0x1A && (b[1] & 0xFF) == 0x45
                    && (b[2] & 0xFF) == 0xDF && (b[3] & 0xFF) == 0xA3;
            case "application/zip",
                 "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                 "application/vnd.openxmlformats-officedocument.presentationml.presentation" -> b.length >= 4
                    && b[0] == 'P' && b[1] == 'K'
                    && ((b[2] == 0x03 && b[3] == 0x04) || (b[2] == 0x05 && b[3] == 0x06));
            case "application/msword", "application/vnd.ms-powerpoint" -> b.length >= 8
                    && (b[0] & 0xFF) == 0xD0 && (b[1] & 0xFF) == 0xCF
                    && (b[2] & 0xFF) == 0x11 && (b[3] & 0xFF) == 0xE0
                    && (b[4] & 0xFF) == 0xA1 && (b[5] & 0xFF) == 0xB1
                    && (b[6] & 0xFF) == 0x1A && (b[7] & 0xFF) == 0xE1;
            case "text/plain" -> {
                int checkLen = Math.min(b.length, 4096);
                for (int i = 0; i < checkLen; i++) {
                    if (b[i] == 0x00) {
                        yield false;
                    }
                }
                yield true;
            }
            default -> false;
        };
    }
}
