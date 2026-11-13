use std::fmt;
use std::io::{self, Read, Write};

/// Largest message the host accepts from the browser.
pub const MAX_INCOMING: u32 = 64 * 1024;

#[derive(Debug)]
pub enum ProtocolError {
    TooLarge(u32),
    Truncated,
    Io(io::Error),
}

impl fmt::Display for ProtocolError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ProtocolError::TooLarge(len) => {
                write!(
                    f,
                    "message of {len} bytes exceeds the {MAX_INCOMING}-byte limit"
                )
            }
            ProtocolError::Truncated => f.write_str("input ended in the middle of a message"),
            ProtocolError::Io(err) => write!(f, "i/o error: {err}"),
        }
    }
}

impl std::error::Error for ProtocolError {}

/// Reads one length-prefixed message; `Ok(None)` means stdin closed between messages.
pub fn read_frame(reader: &mut impl Read) -> Result<Option<Vec<u8>>, ProtocolError> {
    let mut len_bytes = [0u8; 4];
    let mut filled = 0;
    while filled < len_bytes.len() {
        match reader.read(&mut len_bytes[filled..]) {
            Ok(0) if filled == 0 => return Ok(None),
            Ok(0) => return Err(ProtocolError::Truncated),
            Ok(n) => filled += n,
            Err(err) if err.kind() == io::ErrorKind::Interrupted => {}
            Err(err) => return Err(ProtocolError::Io(err)),
        }
    }
    let len = u32::from_ne_bytes(len_bytes);
    if len > MAX_INCOMING {
        return Err(ProtocolError::TooLarge(len));
    }
    let mut body = vec![0u8; len as usize];
    reader
        .read_exact(&mut body)
        .map_err(|err| match err.kind() {
            io::ErrorKind::UnexpectedEof => ProtocolError::Truncated,
            _ => ProtocolError::Io(err),
        })?;
    Ok(Some(body))
}

/// Writes one message with its 4-byte native-order length, then flushes.
pub fn write_frame(writer: &mut impl Write, body: &[u8]) -> io::Result<()> {
    let len = u32::try_from(body.len())
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, "message too large"))?;
    writer.write_all(&len.to_ne_bytes())?;
    writer.write_all(body)?;
    writer.flush()
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::*;

    #[test]
    fn round_trips_a_message() {
        let mut wire = Vec::new();
        write_frame(&mut wire, br#"{"op":"hello"}"#).unwrap();
        let mut reader = Cursor::new(wire);
        assert_eq!(
            read_frame(&mut reader).unwrap().unwrap(),
            br#"{"op":"hello"}"#
        );
        assert!(read_frame(&mut reader).unwrap().is_none());
    }

    #[test]
    fn length_prefix_uses_native_byte_order() {
        let mut wire = Vec::new();
        write_frame(&mut wire, b"{}").unwrap();
        assert_eq!(&wire[..4], &2u32.to_ne_bytes());
        assert_eq!(&wire[4..], b"{}");
    }

    #[test]
    fn clean_eof_is_none() {
        assert!(read_frame(&mut Cursor::new(Vec::new())).unwrap().is_none());
    }

    #[test]
    fn short_length_is_truncated() {
        let err = read_frame(&mut Cursor::new(vec![1, 0])).unwrap_err();
        assert!(matches!(err, ProtocolError::Truncated));
    }

    #[test]
    fn short_body_is_truncated() {
        let mut wire = 10u32.to_ne_bytes().to_vec();
        wire.extend_from_slice(b"{\"o");
        let err = read_frame(&mut Cursor::new(wire)).unwrap_err();
        assert!(matches!(err, ProtocolError::Truncated));
    }

    #[test]
    fn oversized_message_is_rejected_before_its_body_is_read() {
        let mut wire = (MAX_INCOMING + 1).to_ne_bytes().to_vec();
        wire.extend(std::iter::repeat_n(b'x', 32));
        let mut reader = Cursor::new(wire);
        let err = read_frame(&mut reader).unwrap_err();
        assert!(matches!(err, ProtocolError::TooLarge(len) if len == MAX_INCOMING + 1));
        assert_eq!(reader.position(), 4);
    }

    #[test]
    fn message_at_the_limit_is_accepted() {
        let mut wire = MAX_INCOMING.to_ne_bytes().to_vec();
        wire.resize(4 + MAX_INCOMING as usize, b' ');
        let body = read_frame(&mut Cursor::new(wire)).unwrap().unwrap();
        assert_eq!(body.len(), MAX_INCOMING as usize);
    }
}
