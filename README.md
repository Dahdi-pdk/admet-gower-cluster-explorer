<div align="center">

# 🧬 ADMET Gower Cluster Explorer

**Aplikasi web lokal untuk eksplorasi Hierarchical Agglomerative Clustering (HAC) pada matriks jarak Gower ADMET.**

[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![SciPy](https://img.shields.io/badge/SciPy-1.11%2B-8CAAE6?logo=scipy&logoColor=white)](https://scipy.org/)
[![NumPy](https://img.shields.io/badge/NumPy-1.26%2B-013243?logo=numpy&logoColor=white)](https://numpy.org/)
[![Status](https://img.shields.io/badge/Status-Stable-brightgreen)](#)
[![Tests](https://img.shields.io/badge/Tests-18%20py%20%2B%2010%20js-brightgreen)](#-pengujian)
[![No npm deps](https://img.shields.io/badge/npm%20deps-0-orange)](package.json)

<br/>

> Membaca CSV matriks jarak Gower sebagai **satu-satunya sumber data**, menghitung linkage dengan SciPy, selalu menerapkan **optimal leaf ordering (OLO)**, menampilkan dendrogram horizontal interaktif, dan menelusuri hubungan cabang saat hover dengan efek **neon glow (Branch Highlight)**.

</div>

---

## 📑 Daftar Isi

<details open>
<summary><b>Klik untuk buka/tutup</b></summary>

- [✨ Fitur Utama](#-fitur-utama)
- [🏗️ Arsitektur](#️-arsitektur)
- [📂 Struktur Folder](#-struktur-folder)
- [⚡ Instalasi Cepat](#-instalasi-cepat)
- [🚀 Menjalankan Aplikasi](#-menjalankan-aplikasi)
- [🌐 Endpoint REST](#-endpoint-rest)
- [🧪 Pengujian](#-pengujian)
- [📤 Ekspor](#-ekspor)
- [⚠️ Ketidaksesuaian Input](#️-ketidaksesuaian-input)
- [📚 Dokumentasi Lanjutan](#-dokumentasi-lanjutan)

</details>

---

## ✨ Fitur Utama

<table>
<tr>
<td width="50%" valign="top">

### 📥 Impor Data & Validasi
Unggah CSV lewat tombol atau drag-and-drop. Laporan validasi menampilkan nama file, jumlah senyawa, dimensi, status, jumlah sel kosong, rentang Gower, status simetri, diagonal, dan duplikasi. File tidak valid ditolak dan dataset aktif tidak berubah.

### 🧮 Mesin Clustering
Single, Complete, Average, Weighted, dan Ward* (dengan peringatan kompatibilitas). Linkage di-cache per metode; perubahan cutoff **tidak pernah** menghitung ulang linkage.

### 🌳 Dendrogram Interaktif
Horizontal, sumbu jarak Gower mengecil ke kanan (daun di kanan), zoom/pan/reset, pencarian senyawa, label cutoff aktif, pita cluster terpilih, tooltip, dan OLO selalu aktif.

### 🎚️ Dynamic Cutoff
Slider 0.000–0.500 (langkah 0,001), input manual 0–1, dan strategi **Max clusters** yang memilih jumlah cluster terjangkau dari hierarki yang sama.

</td>
<td width="50%" valign="top">

### 🔍 Pelacakan Referensi
Multi-pilih dengan pencarian, warna per referensi, informasi cluster, dan pengelompokan otomatis tanpa duplikat jika beberapa referensi berada di cluster yang sama.

### ✨ Branch Highlight
Hover daun menelusuri cluster-nya pada cutoff aktif (neon glow warna cluster) ditambah jalur leluhur di atas cutoff (amber, putus-putus); hover cabang menelusuri seluruh subtree. Toggle ON/OFF tidak mengubah clustering maupun cutoff.

### 📊 Inspector & Tabel
Jumlah cluster/singleton, cluster referensi, daftar anggota, pemilihan cluster, pencarian, sortir, filter referensi/ukuran, ekspor CSV dan XLSX.

### 📈 Perbandingan Cutoff
0.10/0.15/0.20/0.25 (dapat ditambah/dihapus), jumlah cluster, singleton, penempatan referensi, perubahan anggota (added/removed/Jaccard), dan stabilitas referensi.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🖥️ Header Panel, Hide, dan Focus
Judul, kartu dataset, dan kartu kontrol berada di dalam header; ketiganya dapat disembunyikan. Tombol **FOCUS** menampilkan kartu Dendrogram layar penuh dengan panel melayang yang bergantian menampilkan Control card atau Membership card (satu per satu).

</td>
<td width="50%" valign="top">

### 📱 Responsif Laptop & Ponsel
Pada layar 901–1500 px seluruh antarmuka diperkecil bertahap seperti zoom-out browser (95% turun sampai 75%); pada ≤900 px menjadi satu kolom dengan rel ikon; pada ≤640 px sidebar menjadi bilah navigasi bawah, kartu satu kolom, toolbar dendrogram vertikal, dendrogram muat di layar tanpa geser, dan Focus memakai panel bawah (bottom sheet).

</td>
</tr>
</table>

---

## 🏗️ Arsitektur

```mermaid
flowchart LR
    A[CSV Gower] -->|upload / sample| B[FastAPI backend]
    B --> C[Validasi CSV<br/>engine.py]
    C --> D[Linkage + OLO<br/>SciPy]
    D --> E[(Cache per metode)]
    E --> F[Analyze cutoff<br/>fcluster]
    F --> G[Referensi & Perbandingan]
    G --> H[Export CSV / XLSX]
    D --> I[Frontend SVG Dendrogram<br/>vanilla JS ES modules]
    I --> J[Branch Highlight<br/>neon glow]
```

- **Backend**: FastAPI + SciPy/NumPy/Pandas.
- **Frontend**: HTML, CSS, JavaScript ES module tanpa framework dan tanpa dependensi npm; dendrogram dirender sebagai SVG murni.
- **Worker** (Cloudflare): `worker/` + `wrangler.toml` untuk deployment edge opsional.

---

## 📂 Struktur Folder

<details>
<summary><b>Lihat struktur lengkap</b></summary>

```text
.
├── run.py                         # Launcher lokal (HOST/PORT via env)
├── requirements.txt               # Dependensi Python
├── package.json                   # Hanya "type": "module" + skrip tes Node (tanpa dependensi)
├── sample_data/
│   └── gower_distance.csv         # Salinan identik byte-per-byte dari CSV asli
├── backend/
│   ├── engine.py                  # Validasi CSV, linkage + OLO, cutoff, referensi, perbandingan
│   ├── exports.py                 # Pembuat XLSX 5 sheet
│   └── main.py                    # FastAPI, Store + cache linkage, endpoint REST, static mount
├── static/
│   ├── index.html                 # Semua tampilan: explorer, datasets, references, settings, modal
│   ├── css/styles.css
│   └── js/
│       ├── api.js                 # Pembungkus fetch + unduhan file
│       ├── tree-logic.js          # Logika murni: buildTree, cache cluster, hoverLeaf, hoverMerge
│       ├── dendrogram.js          # Renderer SVG, zoom/pan, cutoff, hover role, tooltip trigger
│       └── app.js                 # State, event, tabel, perbandingan, ekspor, referensi, unggah
├── tests/
│   ├── test_engine.py             # 18 tes validasi Python (FastAPI TestClient + SciPy independen)
│   └── tree_logic.test.mjs        # 10 tes Node untuk branch traversal
├── worker/                        # Worker Cloudflare (edge)
├── docs/
│   ├── ALGORITHM.md               # Algoritma clustering, cutoff, referensi, perbandingan
│   ├── CSV_FORMAT.md              # Format dan aturan validasi CSV
│   ├── BRANCH_TRAVERSAL.md        # Algoritma dan visual branch hover/neon glow
│   ├── USAGE.md                   # Panduan penggunaan aplikasi
│   └── VALIDATION.md              # Bukti dan hasil pengujian ilmiah
└── file input asli:
    ├── Clustering_Gower_Otomatis (1).ipynb
    ├── gower_distance (2).csv
    ├── ADMET Gower Cluster Explorer.pdf
    ├── dendrogram_average_cut0.2.png
    └── Sintetis_140_senyawa.xlsx
```

</details>

---

## ⚡ Instalasi Cepat

**Prasyarat:** Python 3.10+ (diuji dengan Python 3.12) dan browser desktop modern. Node.js 18+ hanya diperlukan untuk menjalankan tes logika frontend; aplikasi tidak memerlukan `npm install`.

```bash
# 1. Buat virtual environment
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate

# 2. Instal dependensi
pip install -r requirements.txt
```

Dependensi: `fastapi`, `uvicorn[standard]`, `numpy`, `scipy`, `pandas`, `openpyxl`, `python-multipart`, `httpx`.

---

## 🚀 Menjalankan Aplikasi

```bash
python run.py
```

Buka <http://localhost:3000>. Dataset contoh `sample_data/gower_distance.csv` dimuat otomatis saat server mulai.

Port dan host dapat diubah:

```bash
PORT=8080 HOST=127.0.0.1 python run.py
# atau
uvicorn backend.main:app --host 0.0.0.0 --port 3000
```

Dokumentasi OpenAPI otomatis tersedia di `/docs`.

---

## 🌐 Endpoint REST

| Metode | Path | Fungsi |
|---|---|---|
| `GET` | `/api/state` | Dataset aktif, laporan validasi, default, daftar metode |
| `POST` | `/api/dataset/upload` | Unggah CSV (multipart `file`); 422 bila tidak valid |
| `POST` | `/api/dataset/sample` | Muat ulang dataset contoh bawaan |
| `POST` | `/api/linkage` | Hitung/ambil linkage + OLO untuk `method` |
| `POST` | `/api/analyze` | Potong linkage di `cutoff` dan lacak `references` |
| `POST` | `/api/compare` | Bandingkan beberapa `cutoffs` pada linkage yang sama |
| `POST` | `/api/export/xlsx` | Unduh buku kerja XLSX |

---

## 🧪 Pengujian

```bash
.venv/bin/python -m unittest discover -s tests -v   # 18 tes: semua lulus
node tests/tree_logic.test.mjs                      # 10 tes: semua lulus
```

Hasil validasi ringkas terhadap dataset yang dilampirkan (Average linkage, SciPy independen):

| Cutoff | Cluster | Singleton |
|---:|---:|---:|
| 0.10 | 140 | 140 |
| 0.15 | 135 | 130 |
| 0.20 | 116 | 93 |
| 0.25 | 63 | 19 |
| 0.30 (default notebook) | 27 | 1 |
| 0.36 | 4 | 0 |

Rincian bukti ada di [docs/VALIDATION.md](docs/VALIDATION.md).

---

## 📤 Ekspor

- **EXPORT CLUSTER CSV** (inspector): anggota cluster terpilih.
- **EXPORT CSV** (tabel): seluruh baris tabel keanggotaan sesuai urutan tampilan.
- **EXPORT COMPARISON CSV**: ringkasan cutoff yang dibandingkan dan stabilitas referensi.
- **EXPORT XLSX**: lima sheet — Summary, Cluster membership, Compound assignment, Reference groups, Cutoff comparison.
- CSV memakai BOM UTF-8, pemisah koma, dan pelindung injeksi formula (`=`, `+`, `-`, `@` diberi awalan `'`). XLSX juga menetralkan sel teks berisiko formula.

---

## ⚠️ Ketidaksesuaian Input

<details>
<summary><b>6 catatan penting sebelum implementasi (klik untuk buka)</b></summary>

1. **Jumlah senyawa.** CSV `gower_distance (2).csv` berisi **140 senyawa** (A0696–A0832, ditambah IBUPROFEN, 5IKR, 2OYU), bukan 132 seperti di mockup/deskripsi. Aplikasi selalu melaporkan jumlah aktual dari CSV.
2. **Nama referensi di Figma tidak ada di CSV.** ASPIRIN dan MEFENAMIC ACID tidak ditemukan. Referensi default diambil dari kandidat yang benar-benar ada di CSV, yaitu **IBUPROFEN, 5IKR, 2OYU**.
3. **Cutoff default.** Notebook sumber memakai `CUTOFF = 0.30`; Figma menampilkan 0.200. Aplikasi memakai default **0.300** agar konsisten dengan notebook. Pada Average linkage, cutoff 0.20 menghasilkan **116 cluster / 93 singleton**, bukan 13 cluster seperti tampilan Figma.
4. **Gambar dendrogram referensi.** `dendrogram_average_cut0.2.png` bukan berasal dari 140 senyawa di CSV ini; gambar tersebut hanya dipakai sebagai acuan gaya visual, bukan data.
5. **Rentang jarak dan slider.** Jarak off-diagonal CSV berkisar **0.1199954–0.5893545** (rata-rata 0.3521005). Slider awal tetap 0.000–0.500; input manual menerima 0–1 dan slider otomatis memanjang bila cutoff > 0.5.
6. **Metode linkage.** Notebook memakai `["average", "complete", "single", "ward"]` dan memperingatkan bahwa Ward bukan pilihan ideal untuk Gower. Prompt mewajibkan Single, Complete, Average, Weighted; **Weighted ditambahkan**, **Ward disediakan sebagai Ward\*** dengan peringatan kompatibilitas, dan **centroid/median tidak disediakan** karena tidak kompatibel secara matematis dengan dissimilaritas non-Euclidean.
7. **Format CSV.** Baris header memiliki sel indeks kosong di awal; matriks 140 × 140, simetris tepat, diagonal nol, tanpa missing value dan tanpa nama ganda. Detail di [docs/CSV_FORMAT.md](docs/CSV_FORMAT.md).

</details>

---

## 📚 Dokumentasi Lanjutan

| Dokumen | Isi |
|---|---|
| [ALGORITHM.md](docs/ALGORITHM.md) | Algoritma clustering, cutoff, referensi, perbandingan |
| [CSV_FORMAT.md](docs/CSV_FORMAT.md) | Format dan aturan validasi CSV |
| [BRANCH_TRAVERSAL.md](docs/BRANCH_TRAVERSAL.md) | Algoritma dan visual branch hover/neon glow |
| [USAGE.md](docs/USAGE.md) | Panduan penggunaan aplikasi |
| [VALIDATION.md](docs/VALIDATION.md) | Bukti dan hasil pengujian ilmiah |

---

## 🤝 Kontribusi

1. Fork repo ini.
2. Buat branch fitur: `git checkout -b fitur/nama-fitur`.
3. Commit perubahan: `git commit -m "feat: deskripsi singkat"`.
4. Push ke branch: `git push origin fitur/nama-fitur`.
5. Buka Pull Request.

Sebelum PR, pastikan tes lulus:

```bash
.venv/bin/python -m unittest discover -s tests -v
node tests/tree_logic.test.mjs
```

---

## 📄 Lisensi

Lisensi belum ditentukan di repositori ini. Tambahkan file `LICENSE` bila ingin membuka kontribusi publik.

---

<div align="center">

**Dibuat dengan ❤️ untuk eksplorasi clustering ADMET berbasis Gower distance.**

[⬆ Kembali ke atas](#-admet-gower-cluster-explorer)

</div>
