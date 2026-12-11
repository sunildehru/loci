//! A library on disk shared by many callers: one writer, several readers.
//!
//! SQLite in WAL mode lets readers see the last committed state while a
//! writer is busy. Indexing holds the writer for a whole run (it runs OCR and
//! CLIP between writes), so every read path goes through the reader pool and
//! never waits for it.

use crate::store::Store;
use crate::Result;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, MutexGuard};

pub struct Library {
    path: PathBuf,
    writer: Mutex<Store>,
    readers: Vec<Mutex<Store>>,
    next: AtomicUsize,
}

impl Library {
    /// Open (and migrate) the library, plus `readers` read-only connections.
    pub fn open(path: &Path, readers: usize) -> Result<Self> {
        let writer = Store::open(path)?;
        let readers = (0..readers.max(1))
            .map(|_| Store::open_reader(path).map(Mutex::new))
            .collect::<Result<Vec<_>>>()?;
        Ok(Self {
            path: path.to_path_buf(),
            writer: Mutex::new(writer),
            readers,
            next: AtomicUsize::new(0),
        })
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// The single writer. Hold it only for work that must write.
    pub fn write(&self) -> MutexGuard<'_, Store> {
        self.writer.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Any free reader, or the next one in turn if all are busy.
    pub fn read(&self) -> MutexGuard<'_, Store> {
        for reader in &self.readers {
            if let Ok(guard) = reader.try_lock() {
                return guard;
            }
        }
        let i = self.next.fetch_add(1, Ordering::Relaxed) % self.readers.len();
        self.readers[i].lock().unwrap_or_else(|p| p.into_inner())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::time::{Duration, Instant};

    #[test]
    fn reads_proceed_while_the_writer_is_held() {
        let dir = tempfile::tempdir().unwrap();
        let lib = Arc::new(Library::open(&dir.path().join("library.db"), 2).unwrap());
        lib.write()
            .add_shelf("T", dir.path().to_str().unwrap())
            .unwrap();

        let held = Arc::clone(&lib);
        let (tx, rx) = std::sync::mpsc::channel();
        let writer = std::thread::spawn(move || {
            let _guard = held.write();
            tx.send(()).unwrap();
            std::thread::sleep(Duration::from_millis(400));
        });
        rx.recv().unwrap();

        let started = Instant::now();
        let shelves = lib.read().shelves().unwrap();
        assert_eq!(shelves.len(), 1);
        assert!(
            started.elapsed() < Duration::from_millis(200),
            "a read waited for the writer"
        );
        writer.join().unwrap();
    }

    #[test]
    fn readers_cannot_write() {
        let dir = tempfile::tempdir().unwrap();
        let lib = Library::open(&dir.path().join("library.db"), 1).unwrap();
        assert!(lib
            .read()
            .add_shelf("T", dir.path().to_str().unwrap())
            .is_err());
    }
}
