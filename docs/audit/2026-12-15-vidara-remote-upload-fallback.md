# Fallback remote upload Vidara

Upload multipart langsung bisa gagal/timeout di server Vidara. Fallback:
file disajikan sementara lewat URL publik acak (instabox-port, cadangan
localtunnel/cloudflared), Vidara menarik via /upload/url, publish ditutup
segera setelah filecode didapat. Jalur langsung tetap utama; fallback hanya
saat gagal (bukan daily limit). VIDARA_FORCE_REMOTE=1 untuk tes.

Tes 15 Des 2026: file 11 MB via fallback paksa, filecode didapat 6 dtk,
terverifikasi /video/info, file tes dihapus dari Vidara.
