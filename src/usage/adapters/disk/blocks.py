# What folders really take on the disk: a block that several files share counts once. du counts it each time.
# Linux: the file system tells where the parts of a file lie (FIEMAP). macOS: files of one clone id share their blocks,
# and getattrlistbulk tells that for a whole folder in one call.
# In, as JSON on stdin: {"seconds": to end within, "jobs": [{"folder", "without": [folders inside it], "before": seconds}]}
# The order of the jobs says who gets a shared block. Out: [{"bytes", "why_not", "took", "large"}] in the same order; "large"
# holds [path, bytes] of each file from "large_from" bytes up. A file in "without" is not counted either.
import collections, ctypes, errno, json, os, stat, struct, sys, threading, time

MAC = sys.platform == "darwin"
# smaller files are not asked where they lie: it costs an open for each, and there is little to gain
ASKED_FROM = 1 << 20


class Denied(Exception):
    pass


class Late(Exception):
    pass


def gone(error):
    """What vanished during the walk takes nothing; any other failure leaves the sum incomplete."""
    if error.errno not in (errno.ENOENT, errno.ENOTDIR):
        raise Denied()


class Tally:
    def __init__(self, large_from):
        self.own, self.shared = 0, {}
        self.large_from, self.large = large_from, []

    def seen(self, path, bytes):
        if bytes >= self.large_from:
            self.large.append((path, bytes))


if MAC:
    libc = ctypes.CDLL(None, use_errno=True)
    # struct attrlist: the attributes that come back, in this order; the clone id is ATTR_CMNEXT_CLONEID
    ASK = struct.pack("=HHIIIII", 5, 0, 0x80000000 | 0x1 | 0x8 | 0x02000000, 0, 0, 0x1 | 0x4, 0x100)
    # length, five words of what came back, name (offset, length), kind, number | links, bytes | clone
    ENTRY, ROOM = struct.Struct("=6IiIIQIqQ"), 1 << 18
    WHOLE = 0x02000009

    def walk(folder, without, device, until, tally):
        todo, buffer = [folder], ctypes.create_string_buffer(ROOM + ENTRY.size)
        while todo:
            if time.time() > until:
                raise Late()
            here = todo.pop()
            try:
                fd = os.open(here, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
            except OSError as e:
                gone(e)
                continue
            try:
                if os.fstat(fd).st_dev != device:
                    continue
                while (count := libc.getattrlistbulk(fd, ASK, buffer, ROOM, ctypes.c_uint64(0x20))) != 0:
                    if count < 0:
                        raise Denied()
                    at = 0
                    for _ in range(count):
                        length, common, _v, _d, _f, extra, name, size, kind, number, links, taken, clone = ENTRY.unpack_from(buffer, at)
                        if common & WHOLE != WHOLE:
                            raise Denied()
                        if kind == 2:
                            path = os.path.join(here, os.fsdecode(buffer[at + 24 + name:at + 24 + name + size - 1]))
                            if path not in without:
                                todo.append(path)
                        elif kind == 1:
                            path = os.path.join(here, os.fsdecode(buffer[at + 24 + name:at + 24 + name + size - 1]))
                            if path in without:
                                at += length
                                continue
                            tally.seen(path, taken)
                            if extra and clone:
                                tally.shared[("clone", clone)] = taken
                            elif links > 1:
                                tally.shared[("link", number)] = taken
                            else:
                                tally.own += taken
                        at += length
            finally:
                os.close(fd)
else:
    import fcntl

    def extents(path, s):
        """The bytes of a file that are its own, and the blocks it shares with others."""
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | (os.O_NOATIME if s.st_uid == os.getuid() else 0))
        own, shared, start = 0, {}, 0
        try:
            while True:
                buffer = bytearray(struct.pack("=QQIIII", start, 2**63 - 1, 0, 0, 100, 0) + b"\0" * 5600)
                fcntl.ioctl(fd, 0xC020660B, buffer)
                count, last = struct.unpack_from("=I", buffer, 20)[0], False
                for i in range(count):
                    logical, physical, length = struct.unpack_from("=QQQ", buffer, 32 + i * 56)
                    flags = struct.unpack_from("=I", buffer, 32 + i * 56 + 40)[0]
                    last, start = flags & 1, logical + length
                    if flags & 0x2000:
                        shared[("block", physical)] = length
                    else:
                        own += length
                if last or not count:
                    return own, shared
        finally:
            os.close(fd)

    def file(path, s, tally):
        link = ("link", s.st_dev, s.st_ino) if s.st_nlink > 1 else None
        if link in tally.shared:
            return
        own, shared = s.st_blocks * 512, {}
        if s.st_size >= ASKED_FROM:
            try:
                own, shared = extents(path, s)
            except OSError:
                # a file system that does not tell, or a file that may not be opened: its own count is all of it
                pass
        tally.shared.update(shared)
        if link:
            tally.shared[link] = own
        else:
            tally.own += own

    def walk(folder, without, device, until, tally):
        todo = [folder]
        while todo:
            if time.time() > until:
                raise Late()
            try:
                with os.scandir(todo.pop()) as entries:
                    for n, entry in enumerate(entries):
                        if n % 256 == 255 and time.time() > until:
                            raise Late()
                        try:
                            s = entry.stat(follow_symlinks=False)
                        except OSError as e:
                            gone(e)
                            continue
                        if stat.S_ISDIR(s.st_mode):
                            # number 256 on another device is a btrfs subvolume, which lies on the same disk
                            if entry.path not in without and (s.st_dev == device or s.st_ino == 256):
                                todo.append(entry.path)
                        elif stat.S_ISREG(s.st_mode) and entry.path not in without:
                            tally.seen(entry.path, s.st_blocks * 512)
                            file(entry.path, s, tally)
            except OSError as e:
                gone(e)


def main():
    asked = json.load(sys.stdin)
    jobs, until = asked["jobs"], time.time() + asked["seconds"]
    found = [{"bytes": None, "why_not": "no time", "took": None} for _ in jobs]
    tallies = [None] * len(jobs)
    left = collections.deque(sorted(range(len(jobs)), key=lambda i: jobs[i]["before"]))

    # one hand takes the quickest that is left and the other the slowest, so no large folder keeps the small ones waiting
    def hand(take):
        while time.time() < until:
            try:
                i = take()
            except IndexError:
                return
            started, tally = time.time(), Tally(asked["large_from"])
            try:
                folder = jobs[i]["folder"]
                walk(folder, set(jobs[i]["without"]), os.stat(folder).st_dev, until, tally)
                tallies[i] = tally
                found[i] = {"bytes": 0, "why_not": None, "took": time.time() - started}
            except Late:
                pass
            except (Denied, OSError):
                found[i]["why_not"] = "not allowed"

    hands = [threading.Thread(target=hand, args=(take,), daemon=True) for take in (left.popleft, left.pop)]
    for t in hands:
        t.start()
    for t in hands:
        t.join(max(0, until - time.time()) + 0.2)

    seen, out = set(), []
    for tally, one in zip(list(tallies), list(found)):
        if tally is None:
            out.append({**one, "bytes": None, "why_not": one["why_not"] or "no time"})
            continue
        out.append({**one, "large": tally.large, "bytes": tally.own + sum(n for key, n in tally.shared.items() if key not in seen)})
        seen.update(tally.shared)
    json.dump(out, sys.stdout)
    sys.stdout.flush()
    # a hand stuck in the file system must not keep the program
    os._exit(0)


main()
