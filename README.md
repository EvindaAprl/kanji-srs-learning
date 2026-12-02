# Kotoji — Platform Pembelajaran Kanji & Kosakata Jepang (SRS)

**Kotoji** adalah platform web pembelajaran huruf Kanji dan Kosakata bahasa Jepang yang dirancang khusus untuk penutur bahasa Indonesia. Aplikasi ini memadukan **cerita mnemonik imajinatif** dengan sistem pengulangan terjadwal (**Spaced Repetition System / SRS**) adaptif untuk membantu pembelajar memahami cara baca dan arti Kanji secara bertahap, terukur, dan jangka panjang.

🔗 **Akses Aplikasi (Live):** [kanji-srs-learning.web.app](https://kanji-srs-learning.web.app)

## Ringkasan Kurikulum

- **2000 Kanji Terkurasi (JLPT N5–N4):** Dilengkapi arti bahasa Indonesia, bacaan _On'yomi_ & _Kun'yomi_, uraian komponen radikal, serta cerita mnemonik.

- **1200 Kosakata Kontekstual (JLPT N5–N3):** Dilengkapi cara baca, arti, dan contoh kalimat penggunaan dalam bahasa Jepang.

- **Alur Buka Materi Otomatis (_Kanji-to-Vocabulary_):** Kosakata baru hanya akan terbuka secara otomatis setelah seluruh Kanji penyusunnya dipelajari dan lulus tahap pengulangan awal (**Tahap 3 SRS**).

## Fitur Utama

### 1. Mesin SRS Adaptif 7 Tahap & Anti-Menumpuk

- **Interval Bertahap:** Kartu yang lulus kuis masuk ke jadwal _Review_ dengan interval `4 jam` $\rightarrow$ `12 jam` $\rightarrow$ `2 hari` $\rightarrow$ `6 hari` $\rightarrow$ `16 hari` hingga mencapai status **Burned** (hafal permanen). Kecepatan interval menyesuaikan tingkat akurasi pengguna.

- **Sistem Kuota & Anti-Burnout:** Membatasi maksimal **18 kartu pelajaran baru per 12 jam** dengan jeda **30 menit** antar-sesi, serta membatasi kartu labil (_Apprentice_) maksimal **15 kartu** sekaligus.

- **Pemulihan Antrean Otomatis:** Jika pengguna absen belajar lebih dari 24 jam, sistem otomatis menggeser jadwal dan memecah antrean _Review_ menjadi gelombang kecil agar tidak menumpuk.

### 2. Sesi Pelajaran & Kuis Ramah Pemula

- **Batch Pembelajaran Terukur:** Menyajikan 4 hingga 7 kartu baru per sesi yang langsung diikuti kuis evaluasi arti dan cara baca.

- **Asisten Input & Pelafalan:** Dilengkapi konversi otomatis ketikan huruf Latin ke Kana (_Romaji-to-Kana_), toleransi salah ketik (_typo tolerance_) untuk jawaban arti bahasa Indonesia, tombol audio pelafalan bahasa Jepang, opsi sembunyikan Romaji, serta contekan **Tabel Hiragana & Katakana** bawaan.

### 3. Klinik Kartu Rawan Lupa (_Leech Drill_)

- Kartu yang salah dijawab sebanyak $\ge 3$ kali otomatis ditandai sebagai **Leech** dan ditahan kelulusannya menuju status _Burned_.

- Pengguna dapat melatih kartu bermasalah secara terpisah melalui menu **Leech Drill** hingga hafalan kembali stabil tanpa mengganggu jadwal _Review_ reguler.

### 4. Pustaka Kurikulum & Dasbor Progres

- **Katalog Interaktif:** Pencarian Kanji dan Kosakata berdasarkan karakter, arti, atau cara baca, dilengkapi filter status (_Sudah Dipelajari_, _Terkunci_, _Burned_).

- **Analitik & Reset Mandiri:** Memantau distribusi kartu (_Labil_, _Matang_, _Burned_), _streak_ harian sesuai zona waktu lokal, riwayat aktivitas 7 hari terakhir, estimasi waktu _Review_ berikutnya, serta fitur reset progres akun dari nol.

### 5. Autentikasi, Keamanan Cloud & Manajemen Sistem

- **Sinkronisasi Multi-Perangkat:** Mendukung pendaftaran dan login via **Google Sign-In** maupun **Email & Kata Sandi** (termasuk fitur _reset password_ via email).

- **Isolasi Data Pengguna:** Dikonfigurasi dengan aturan keamanan database yang ketat sehingga setiap pengguna hanya dapat membaca dan mengelola riwayat belajar miliknya sendiri.

- **Mode Pemeliharaan (_Maintenance Mode_):** Menampilkan spanduk pengumuman jadwal pemeliharaan di bagian atas aplikasi dan mengalihkan akses sementara ke halaman status _maintenance_ saat pembaruan database/sistem berlangsung.

## Arsitektur & Teknologi

- **Frontend:** HTML5, CSS3, Modern JavaScript (dikembangkan melalui _rapid prototyping_ di Google AI Studio)

- **Curriculum Data Engine:** Struktur skema JSON terkurasi sebagai basis logika relasi radikal, mnemonik, dan prasyarat kosakata.

- **Authentication:** Firebase Authentication (Google OAuth & Email/Password)

- **Database:** Cloud Firestore (NoSQL real-time database & Security Rules)

- **Hosting & Deployment:** Firebase Hosting

> **Catatan Repositori:** Demi menjaga keamanan kredensial layanan dan integritas data kurikulum terkurasi, file konfigurasi kunci Firebase serta dataset JSON utama tidak disertakan di dalam repositori publik ini. Untuk mencoba aplikasi secara langsung dengan fitur penuh, silakan kunjungi tautan **Live App** di atas.

## Alur Penggunaan Singkat

1. **Masuk / Daftar:** Buka [kanji-srs-learning.web.app](https://kanji-srs-learning.web.app) dan masuk menggunakan akun Google atau Email agar progres tersimpan di cloud.

2. **Mulai Pelajaran (_Lessons_):** Pelajari kartu Kanji pertama beserta radikal dan cerita mnemoniknya, lalu selesaikan kuis singkat di akhir sesi.

3. **Lakukan Pengulangan (_Reviews_):** Kembali saat jadwal _Review_ tiba untuk menguji ingatan arti dan cara baca hingga kartu naik tahap dan membuka kosakata terkait.

4. **Evaluasi & Latihan Khusus:** Pantau perkembangan melalui dasbor utama dan gunakan fitur **Leech Drill** apabila terdapat kartu yang sering keliru dijawab.
