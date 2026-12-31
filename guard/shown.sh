# What a text for the person's yes may hold: docs/guards.md, part 11. Read by found.sh and once.sh.

# A value on one line that cannot pass for another. Letters of any language stay; what breaks a line, cannot be seen,
# looks like a space or turns the writing around is a `?`.
shown() {
  ( unset PERL_UNICODE PERL5OPT PERL5LIB
    printf '%s' "$1" | perl -0777 -pe '
      if (utf8::decode($_)) { s/[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\x{2800}\x{FFF9}-\x{FFFB}]|(?! )\p{Zs}/?/g; utf8::encode($_) }
      else { s/[^\x20-\x7E]/?/g }' )
}

# Whether a file holds what looks like a key or a password, by the shapes that whoever issues them gives them.
secret_in() {
  ( unset PERL_UNICODE PERL5OPT PERL5LIB
    perl -0777 -ne '
      utf8::decode($_);
      my $word = qr/(?:password|passwd|passphrase|passcode|passwort|kennwort|pwd|has(?:\x{142}|l)[aeo]|secret|token|api[ _-]?key|access[_-]?key)/i;
      exit 0 if /-----BEGIN [A-Z ]*PRIVATE KEY/ or /\bAGE-SECRET-KEY-1/
        or /\b(?:AKIA|ASIA)[A-Z\d]{16}\b/ or /\bgh[pousr]_[A-Za-z\d]{30,}/ or /\bgithub_pat_\w{30,}/ or /\bgl[a-z]{2,5}-[\w-]{16,}/
        or /\bsk-[\w-]{20,}/ or /\b[sr]k_(?:live|test)_[A-Za-z\d]{16,}/ or /\bwhsec_[\w+\/=-]{16,}/ or /\bxox[a-z]-[\w-]{10,}/ or /\bxapp-[\w-]{10,}/
        or /\bAIza[\w-]{35}/ or /\bya29\.[\w.-]{20,}/ or /\bGOCSPX-[\w-]{20,}/ or /\bnpm_[A-Za-z\d]{36}\b/ or /\bpypi-[\w-]{40,}/ or /\bhf_[A-Za-z\d]{20,}/
        or /\btskey-[\w-]{10,}/ or /\bAT[AC]TT3[\w=.-]{20,}/ or /\bdckr_pat_[\w-]{20,}/ or /\bhv[sbr]\.[\w-]{20,}/ or /\bdo[opr]_v1_[\da-f]{32,}/
        or /\blin_api_[A-Za-z\d]{20,}/ or /\bshp[a-z]{2}_[\da-f]{32}/ or /\bSG\.[\w-]{16,}\.[\w-]{16,}/ or /\b\d{6,12}:AA[\w-]{30,}/
        or /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/ or /\b(?:basic|bearer)\s+[\w.~+\/-]{12,}/i
        or /${word}[\w-]{0,20}["\x27]?\s*[:=]\s*["\x27]?[^\s"\x27]{6,}/ or /-[\w-]*${word}["\x27]?[ \t]+["\x27]?[^\s"\x27]{6,}/
        or /(?<![\w+.-])[a-z][a-z\d+.-]*:\/\/[^\s\/:@]*:[^\s\/]+@/i;
      exit 1' "$1" )
}
