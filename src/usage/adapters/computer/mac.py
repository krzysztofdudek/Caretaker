# What runs on a Mac, asked of the system itself. It stays, and answers each line on stdin with one line of JSON: "look"
# with what runs, "person" with how long nobody has touched the computer, whether its screen
# is locked and whether its display is held on.
# Its arguments are what `SERVICE` and `QUESTIONS` below take, then the names of the variables that say whose a program
# is; no other variable leaves it.
import ctypes, json, os, re, struct, subprocess, sys

lib = ctypes.CDLL('/usr/lib/libSystem.B.dylib', use_errno=True)
# the files of the services whose asker is looked for, and how many programs a look asks at most
SERVICE, QUESTIONS = re.compile(sys.argv[1]), int(sys.argv[2])
MARKS = set(sys.argv[3:])

# struct kinfo_proc: where the start, the name, the person and the parent stand in it
KINFO, START, COMM, UID, PARENT = 648, 0, 243, 420, 560


def sysctl(mib, size):
    names = (ctypes.c_int * len(mib))(*mib)
    buffer, length = ctypes.create_string_buffer(size), ctypes.c_size_t(size)
    if lib.sysctl(names, len(mib), buffer, ctypes.byref(length), None, 0) != 0:
        return None
    return buffer.raw[:length.value]


def named(name, size):
    buffer, length = ctypes.create_string_buffer(size), ctypes.c_size_t(size)
    if lib.sysctlbyname(name.encode(), buffer, ctypes.byref(length), None, 0) != 0:
        return None
    return buffer.raw[:length.value]


def number(name):
    found = named(name, 8)
    return None if found is None else int.from_bytes(found, 'little')


def everything():
    """One kinfo_proc for each program; None when the system does not give them."""
    mib = (ctypes.c_int * 3)(1, 14, 0)
    for _ in range(3):
        length = ctypes.c_size_t(0)
        if lib.sysctl(mib, 3, None, ctypes.byref(length), None, 0) != 0:
            return None
        # room for those that begin between the two calls
        size = length.value + 64 * KINFO
        found = sysctl([1, 14, 0], size)
        if found is not None:
            return [found[at:at + KINFO] for at in range(0, len(found), KINFO)]
    return None


class Base(ctypes.Structure):
    _fields_ = [('numer', ctypes.c_uint32), ('denom', ctypes.c_uint32)]


base = Base()
lib.mach_timebase_info(ctypes.byref(base))


def seconds(ticks):
    return ticks * base.numer / base.denom / 1e9


# struct rusage_info_v2
class Usage(ctypes.Structure):
    _fields_ = [('uuid', ctypes.c_uint8 * 16)] + [(n, ctypes.c_uint64) for n in (
        'user', 'system', 'idle_wakeups', 'wakeups', 'pageins', 'wired', 'resident', 'footprint', 'start', 'exit',
        'child_user', 'child_system', 'child_idle_wakeups', 'child_wakeups', 'child_pageins', 'child_elapsed', 'read', 'written')]


def usage(pid):
    found = Usage()
    if lib.proc_pid_rusage(pid, 2, ctypes.byref(found)) != 0:
        return {'cpu': None, 'ended': None, 'memory': None}
    return {'cpu': seconds(found.user + found.system), 'ended': seconds(found.child_user + found.child_system), 'memory': found.footprint}


def path_of(pid):
    buffer = ctypes.create_string_buffer(4096)
    return os.fsdecode(buffer.value) if lib.proc_pidpath(pid, buffer, 4096) > 0 else None


def folder_of(pid):
    # PROC_PIDVNODEPATHINFO: the current folder's path stands after the 152 bytes of its file's figures
    buffer = ctypes.create_string_buffer(2352)
    if lib.proc_pidinfo(pid, 9, ctypes.c_uint64(0), buffer, 2352) != 2352:
        return None
    return os.fsdecode(buffer.raw[152:152 + 1024].split(b'\0', 1)[0]) or None


ARGUMENTS = int.from_bytes(named('kern.argmax', 4) or b'', 'little') or 1 << 20


def arguments(pid):
    """The words of its command and its marks. Marks are None where the system hides the environment."""
    found = sysctl([1, 49, pid], ARGUMENTS)
    if found is None or len(found) < 4:
        return None, None
    count = struct.unpack_from('=i', found)[0]
    # the path of its file, then zeros up to the first word
    rest = found[4:].split(b'\0', 1)[1].lstrip(b'\0')
    words = rest.split(b'\0')
    environment = []
    for one in words[count:]:
        if not one:
            break
        environment.append(one)
    marks = {}
    for one in environment:
        name, _, value = one.partition(b'=')
        if os.fsdecode(name) in MARKS:
            marks[os.fsdecode(name)] = value.decode(errors='replace')
    return [w.decode(errors='replace') for w in words[:count]], (marks if environment else None)


# asked once for each new program
known = {}


def program(info):
    pid = struct.unpack_from('=i', info, 40)[0]
    started = struct.unpack_from('=q', info, START)[0]
    path = path_of(pid)
    responsible = lib.responsibility_get_pid_responsible_for_pid(pid)
    out = {'number': pid, 'parent': struct.unpack_from('=i', info, PARENT)[0], 'responsible': responsible if responsible > 0 else None,
           'started': started, 'path': path,
           'comm': info[COMM:COMM + 17].split(b'\0', 1)[0].decode(errors='replace'), **usage(pid)}
    own = struct.unpack_from('=I', info, UID)[0] == os.getuid()
    key = (pid, started, path)
    if key not in known:
        words, marks = arguments(pid) if own else (None, None)
        known[key] = marks
        out['argv'] = words
    out['marks'] = known[key]
    out['folder'] = folder_of(pid) if own else None
    return key, out


# the program that asked for each service that is looked after, once it is found or all were asked; None where nothing told
askers, tried = {}, {}


def services(pid):
    """The numbers of the programs that macOS runs for this one, as launchd lists them without a password."""
    try:
        said = subprocess.run(['/bin/launchctl', 'print', f'pid/{pid}'], capture_output=True, text=True, errors='replace', timeout=2).stdout
    except (OSError, subprocess.TimeoutExpired):
        return []
    block = said.partition('\tservices = {\n')[2].partition('\n\t}')[0]
    return [int(n) for n in re.findall(r'^\s+([1-9]\d*)\s', block, re.M)]


def ask(found):
    """Who asked for each such service below an application where agents work. A look asks only so many programs, and
    the next goes on: the newest first, each once."""
    agents = {one['responsible'] for _, one in found if one['marks']}
    # the system runs a service for another program and is its parent
    waiting = [(key, one) for key, one in found
               if key not in askers and one['parent'] == 1 and not one['marks'] and one['responsible'] in agents
               and one['responsible'] != one['number'] and SERVICE.search(one['path'] or '')]
    said = {}
    for key, service in waiting:
        done = tried.setdefault(key, set())
        # the one that asked began no later than what it asked for
        others = sorted(((k, o) for k, o in found if k not in done and k != key and o['responsible'] == service['responsible']
                         and o['started'] <= service['started']), key=lambda pair: (-pair[1]['started'], -pair[1]['number']))
        for other, one in others:
            number = one['number']
            if number not in said:
                if len(said) >= QUESTIONS:
                    break
                said[number] = services(number)
            done.add(other)
            if service['number'] in said[number]:
                askers[key] = number
                break
        else:
            askers[key] = None


ticks = os.sysconf('SC_CLK_TCK')
last, total = None, 0


def busy():
    """Seconds that all cores have worked so far; the system counts in 32 bits, which wrap after some weeks."""
    global last, total
    found, count = (ctypes.c_uint32 * 4)(), ctypes.c_uint32(4)
    if lib.host_statistics(lib.mach_host_self(), 3, found, ctypes.byref(count)) != 0:
        return None
    now = [found[0], found[1], found[3]]
    total += sum(now) if last is None else sum((a - b) % 2**32 for a, b in zip(now, last))
    last = now
    return total / ticks


class Pages(ctypes.Structure):
    _fields_ = [(n, ctypes.c_uint32) for n in ('free', 'active', 'inactive', 'wired')] \
        + [(n, ctypes.c_uint64) for n in ('zero_filled', 'reactivations', 'pageins', 'pageouts', 'faults', 'cow', 'lookups', 'hits', 'purges')] \
        + [(n, ctypes.c_uint32) for n in ('purgeable', 'speculative')] \
        + [(n, ctypes.c_uint64) for n in ('decompressions', 'compressions', 'swapins', 'swapouts')] \
        + [(n, ctypes.c_uint32) for n in ('compressor', 'throttled', 'external', 'internal')] \
        + [('uncompressed', ctypes.c_uint64)]


def computer():
    memory = number('hw.memsize')
    left = number('kern.memorystatus_level')
    # what programs hold for themselves and what is wired, without the cache of files; packed and swapped out parts at
    # their own size, as a program's footprint counts them
    pages, count = Pages(), ctypes.c_uint32(ctypes.sizeof(Pages) // 4)
    used = free = None
    if lib.host_statistics64(lib.mach_host_self(), 4, ctypes.byref(pages), ctypes.byref(count)) == 0:
        used = (pages.internal - pages.purgeable + pages.wired + pages.uncompressed) * os.sysconf('SC_PAGE_SIZE')
        # what holds packed parts takes its own size here; the cache of files the system gives back by itself
        held = (max(0, pages.internal - pages.purgeable) + pages.wired + pages.compressor) * os.sysconf('SC_PAGE_SIZE')
        free = None if memory is None else max(0, memory - held)
    virtual = number('kern.hv_vmm_present')
    return {'cpu': busy(), 'memory': memory, 'memory_used': used, 'memory_free': free,
            'memory_left': None if memory is None or left is None else memory * left // 100,
            'machine': None if virtual is None else virtual == 1}


# the types of a hold that keeps the display on; the second is the older name of the first
DISPLAY = ('PreventUserIdleDisplaySleep', 'NoDisplaySleepAssertion')


class Registry:
    """The system's registry of devices, which also says whose session is on the screen, and which holds on sleep stand. It
    asks nobody for a permission and opens no window, where the calls of the window server ask for one; and it tells when
    something was touched, never what, and that the display is held, never by whom."""
    UTF8, WHOLE_64 = 0x08000100, 4

    def __init__(self):
        self.kit = ctypes.CDLL('/System/Library/Frameworks/IOKit.framework/IOKit')
        self.core = ctypes.CDLL('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')
        thing, port = ctypes.c_void_p, ctypes.c_uint32
        for function, gives, takes in (
                (self.kit.IORegistryGetRootEntry, port, [port]),
                (self.kit.IOServiceMatching, thing, [ctypes.c_char_p]),
                (self.kit.IOServiceGetMatchingService, port, [port, thing]),
                (self.kit.IORegistryEntryCreateCFProperty, thing, [port, thing, thing, port]),
                (self.core.CFStringCreateWithCString, thing, [thing, ctypes.c_char_p, port]),
                (self.core.CFGetTypeID, ctypes.c_ulong, [thing]),
                (self.core.CFArrayGetTypeID, ctypes.c_ulong, []),
                (self.core.CFArrayGetCount, ctypes.c_long, [thing]),
                (self.core.CFArrayGetValueAtIndex, thing, [thing, ctypes.c_long]),
                (self.core.CFDictionaryGetValue, thing, [thing, thing]),
                (self.core.CFBooleanGetTypeID, ctypes.c_ulong, []),
                (self.core.CFBooleanGetValue, ctypes.c_bool, [thing]),
                (self.core.CFNumberGetTypeID, ctypes.c_ulong, []),
                (self.core.CFNumberGetValue, ctypes.c_bool, [thing, ctypes.c_long, thing]),
                (self.kit.IOPMCopyAssertionsStatus, ctypes.c_int, [ctypes.POINTER(thing)]),
                (self.core.CFRelease, None, [thing])):
            function.restype, function.argtypes = gives, takes
        self.names = {name: self.core.CFStringCreateWithCString(None, name.encode(), self.UTF8) for name in (
            'HIDIdleTime', 'IOConsoleUsers', 'IOConsoleLocked', 'kCGSSessionUserIDKey', 'kCGSSessionOnConsoleKey', 'CGSSessionScreenIsLocked',
            *DISPLAY)}
        self.root = self.kit.IORegistryGetRootEntry(0)
        self.touched = self.kit.IOServiceGetMatchingService(0, self.kit.IOServiceMatching(b'IOHIDSystem'))

    def plain(self, value):
        """A yes, a no or a number; None for anything else."""
        kind = self.core.CFGetTypeID(value) if value else None
        if kind == self.core.CFBooleanGetTypeID():
            return bool(self.core.CFBooleanGetValue(value))
        found = ctypes.c_int64()
        if kind == self.core.CFNumberGetTypeID() and self.core.CFNumberGetValue(value, self.WHOLE_64, ctypes.byref(found)):
            return found.value
        return None

    def told(self, entry, name, read):
        value = self.kit.IORegistryEntryCreateCFProperty(entry, self.names[name], None, 0) if entry else None
        if not value:
            return None
        try:
            return read(value)
        finally:
            self.core.CFRelease(value)

    def held(self):
        """Whether some program keeps the display from sleeping; None when the system does not say. What macOS holds itself
        is of a type of its own."""
        levels = ctypes.c_void_p()
        if self.kit.IOPMCopyAssertionsStatus(ctypes.byref(levels)) != 0 or not levels:
            return None
        try:
            # a type that nobody holds stands there with 0, or not at all
            values = [self.core.CFDictionaryGetValue(levels, self.names[name]) for name in DISPLAY]
            found = [self.plain(value) for value in values if value]
            # one that stands there and cannot be read is not nobody's hold
            return True if any(found) else None if None in found else False
        finally:
            self.core.CFRelease(levels)

    def own(self, sessions):
        """Of the person's own session on the screen, whether it is named as locked; None when it is not on the screen."""
        if self.core.CFGetTypeID(sessions) != self.core.CFArrayGetTypeID():
            return None
        for at in range(self.core.CFArrayGetCount(sessions)):
            session = self.core.CFArrayGetValueAtIndex(sessions, at)
            user, shown, locked = (self.plain(self.core.CFDictionaryGetValue(session, self.names[name])) for name in (
                'kCGSSessionUserIDKey', 'kCGSSessionOnConsoleKey', 'CGSSessionScreenIsLocked'))
            if user == os.getuid() and shown is True:
                return {'locked': locked}
        return None

    def person(self):
        own = self.told(self.root, 'IOConsoleUsers', self.own)
        # what is touched while somebody else's session is on the screen is theirs
        if own is None:
            return NOBODY
        idle = self.told(self.touched, 'HIDIdleTime', self.plain)
        # the session names the lock only while it is on, so an open screen is told by the other sign
        locked = True if own['locked'] is True else False if self.told(self.root, 'IOConsoleLocked', self.plain) is False else None
        return {'idle_seconds': None if idle is None or idle < 0 else idle // 10**9, 'locked': locked,
                'display_held': self.held()}


NOBODY = {'idle_seconds': None, 'locked': None, 'display_held': None}
registry = None


def person():
    global registry
    try:
        registry = registry or Registry()
        return registry.person()
    except (OSError, AttributeError):
        # a system without these calls
        return NOBODY


for asked in sys.stdin:
    if asked == 'person\n':
        print(json.dumps(person()), flush=True)
        continue
    listed = everything()
    if listed is None:
        print('null', flush=True)
        continue
    seen, found = {}, []
    for info in listed:
        if struct.unpack_from('=i', info, 40)[0] <= 0:
            continue
        key, one = program(info)
        seen[key] = known[key]
        found.append((key, one))
    known = seen
    ask(found)
    for told in (askers, tried):
        for key in [k for k in told if k not in seen]:
            del told[key]
    programs = [one if askers.get(key) is None else {**one, 'client': askers[key]} for key, one in found]
    print(json.dumps({'programs': programs, 'computer': computer()}), flush=True)
