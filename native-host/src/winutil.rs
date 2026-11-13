//! UTF-16 helpers for Win32 calls.

/// NUL-terminated UTF-16 copy of `s`.
pub fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// # Safety
/// `ptr` must point to a readable, NUL-terminated UTF-16 string.
pub unsafe fn from_wide_ptr(ptr: *const u16) -> String {
    let mut len = 0;
    // SAFETY: the caller guarantees a terminator, so every read stays in bounds.
    unsafe {
        while *ptr.add(len) != 0 {
            len += 1;
        }
        String::from_utf16_lossy(std::slice::from_raw_parts(ptr, len))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wide_round_trip() {
        let buffer = wide("basic-auth-gateway:team-dev");
        assert_eq!(buffer.last(), Some(&0));
        assert_eq!(
            unsafe { from_wide_ptr(buffer.as_ptr()) },
            "basic-auth-gateway:team-dev"
        );
    }
}
