;; Hydraulic kernels in WebAssembly, mirroring the TypeScript sources:
;;   hunterCurva      <- hunterCurva (utils/hunterCurve.ts)
;;   hunterQ          <- hunterQ (utils/hunterCurve.ts)
;;   diametroManning  <- diametroManning (utils/calcSanitaryCore.ts)
;; WASM MVP has no pow/ln, so both are implemented by iteration below ($ln,
;; $exp, $pow). Exports ln/exp/pow are exposed only so the parity script can
;; characterize their error directly; the app never imports this module.
(module
  (memory (export "memory") 1)
  ;; Natural log for x > 0: binary decomposition (mantissa/exponent bit
  ;; extraction) reduces x to m in [1, sqrt(2)) with x = m * 2^e, then
  ;; ln(x) = e*ln(2) + ln(m) with ln(m) = 2*atanh(z), z = (m-1)/(m+1),
  ;; |z| <= 0.1716, summed for 20 odd terms (first omitted term < 1e-31).
  (func $ln
    (param $x f64)
    (result f64)
    (local $bits i64) (local $expBits i64) (local $eOff i64)
    (local $e f64) (local $m f64)
    (local $z f64) (local $z2 f64) (local $sum f64) (local $term f64) (local $i i32)
    (if (f64.ne (local.get $x) (local.get $x)) (then (return (f64.const nan))))
    (if (f64.eq (local.get $x) (f64.const inf)) (then (return (f64.const inf))))
    (if (f64.lt (local.get $x) (f64.const 0)) (then (return (f64.const nan))))
    (if (f64.eq (local.get $x) (f64.const 0)) (then (return (f64.const -inf))))
    (local.set $bits (i64.reinterpret_f64 (local.get $x)))
    (local.set $expBits
      (i64.and (i64.shr_u (local.get $bits) (i64.const 52)) (i64.const 2047)))
    (local.set $eOff (i64.const 0))
    (if (i64.eq (local.get $expBits) (i64.const 0))
      (then
        ;; Subnormal: scale by 2^64 (exact) and re-extract, e -= 64.
        (local.set $x (f64.mul (local.get $x) (f64.const 18446744073709551616)))
        (local.set $bits (i64.reinterpret_f64 (local.get $x)))
        (local.set $expBits
          (i64.and (i64.shr_u (local.get $bits) (i64.const 52)) (i64.const 2047)))
        (local.set $eOff (i64.const -64))))
    ;; Mantissa in [1, 2): exponent field replaced by bias 1023 (1023 << 52).
    (local.set $m
      (f64.reinterpret_i64
        (i64.or
          (i64.and (local.get $bits) (i64.const 4503599627370495))
          (i64.const 4607182418800017408))))
    (local.set $e
      (f64.convert_i64_s
        (i64.add (i64.sub (local.get $expBits) (i64.const 1023)) (local.get $eOff))))
    ;; Reduce to [1, sqrt(2)) so |z| <= 0.1716 and the series converges fast.
    (if (f64.gt (local.get $m) (f64.const 1.4142135623730951))
      (then
        (local.set $m (f64.div (local.get $m) (f64.const 2)))
        (local.set $e (f64.add (local.get $e) (f64.const 1)))))
    (local.set $z
      (f64.div (f64.sub (local.get $m) (f64.const 1)) (f64.add (local.get $m) (f64.const 1))))
    (local.set $z2 (f64.mul (local.get $z) (local.get $z)))
    (local.set $sum (local.get $z))
    (local.set $term (local.get $z))
    (local.set $i (i32.const 1))
    (loop $serie
      (local.set $term (f64.mul (local.get $term) (local.get $z2)))
      (local.set $sum
        (f64.add (local.get $sum)
          (f64.div (local.get $term)
            (f64.convert_i32_s (i32.add (i32.mul (local.get $i) (i32.const 2)) (i32.const 1))))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $serie (i32.le_s (local.get $i) (i32.const 20))))
    (f64.add
      (f64.mul (local.get $e) (f64.const 0.6931471805599453))
      (f64.mul (f64.const 2) (local.get $sum))))
  ;; exp(x) by iteration: halve x until |y| <= 0.35, Taylor series for exp(y)
  ;; with 24 terms (first omitted term < 1e-33), then square m times, where
  ;; m is the number of halvings. Squaring is exact rounding per step; the
  ;; relative error grows by ~2^m, bounded in the parity report.
  (func $exp
    (param $x f64)
    (result f64)
    (local $y f64) (local $sum f64) (local $term f64)
    (local $i i32) (local $m i32) (local $rest i32)
    (if (f64.ne (local.get $x) (local.get $x)) (then (return (f64.const nan))))
    (if (f64.gt (local.get $x) (f64.const 709.782712893384)) (then (return (f64.const inf))))
    (if (f64.lt (local.get $x) (f64.const -745.1332191019411)) (then (return (f64.const 0))))
    (local.set $y (local.get $x))
    (local.set $m (i32.const 0))
    (block $hecho
      (loop $mitad
        (br_if $hecho (f64.le (f64.abs (local.get $y)) (f64.const 0.35)))
        (local.set $y (f64.div (local.get $y) (f64.const 2)))
        (local.set $m (i32.add (local.get $m) (i32.const 1)))
        (br $mitad)))
    (local.set $sum (f64.const 1))
    (local.set $term (f64.const 1))
    (local.set $i (i32.const 1))
    (loop $serie
      (local.set $term
        (f64.div (f64.mul (local.get $term) (local.get $y))
          (f64.convert_i32_s (local.get $i))))
      (local.set $sum (f64.add (local.get $sum) (local.get $term)))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $serie (i32.le_s (local.get $i) (i32.const 24))))
    (local.set $rest (local.get $m))
    (block $fin
      (loop $cuadrar
        (br_if $fin (i32.eqz (local.get $rest)))
        (local.set $sum (f64.mul (local.get $sum) (local.get $sum)))
        (local.set $rest (i32.sub (local.get $rest) (i32.const 1)))
        (br $cuadrar)))
    (local.get $sum))
  ;; pow(x, y) = exp(y * ln(x)) for x >= 0 (the only domain the kernels use:
  ;; Hunter n > 0 and the Manning base, both >= 0 after the guard clauses).
  ;; Negative x returns NaN, matching Math.pow for the fractional exponents
  ;; used here (0.6875, 0.7504, 0.375).
  (func $pow
    (param $x f64) (param $y f64)
    (result f64)
    (if (f64.eq (local.get $y) (f64.const 0)) (then (return (f64.const 1))))
    (if (f64.ne (local.get $x) (local.get $x)) (then (return (f64.const nan))))
    (if (f64.ne (local.get $y) (local.get $y)) (then (return (f64.const nan))))
    (if (f64.lt (local.get $x) (f64.const 0)) (then (return (f64.const nan))))
    (if (f64.eq (local.get $x) (f64.const 0))
      (then
        (if (f64.gt (local.get $y) (f64.const 0))
          (then (return (f64.const 0)))
          (else (return (f64.const inf))))))
    (call $exp (f64.mul (local.get $y) (call $ln (local.get $x)))))
  (func (export "ln") (param $x f64) (result f64) (call $ln (local.get $x)))
  (func (export "exp") (param $x f64) (result f64) (call $exp (local.get $x)))
  (func (export "pow") (param $x f64) (param $y f64) (result f64)
    (call $pow (local.get $x) (local.get $y)))
  (func $hunterCurva (export "hunterCurva") (param $n f64) (result f64)
    (if (f64.le (local.get $n) (f64.const 0))
      (then (return (f64.const 0))))
    (if (result f64) (f64.lt (local.get $n) (f64.const 240))
      (then
        (f64.mul (f64.const 0.1163) (call $pow (local.get $n) (f64.const 0.6875))))
      (else
        (f64.mul (f64.const 0.074) (call $pow (local.get $n) (f64.const 0.7504))))))
  ;; Math.round(x) for the only values hunterQ produces (x >= 0):
  ;; floor(x + 0.5).
  (func $hunterQ (export "hunterQ") (param $n f64) (result f64)
    (f64.div
      (f64.floor
        (f64.add
          (f64.mul
            (call $hunterCurva (local.get $n)) (f64.const 1000))
          (f64.const 0.5)))
      (f64.const 1000)))
  (func $diametroManning (export "diametroManning")
    (param $q f64) (param $n f64) (param $s f64)
    (result f64)
    (if (f64.le (local.get $s) (f64.const 0)) (then (return (f64.const 0))))
    (if (f64.le (local.get $q) (f64.const 0)) (then (return (f64.const 0))))
    (if (f64.le (local.get $n) (f64.const 0)) (then (return (f64.const 0))))
    (call $pow
      (f64.div
        (f64.mul (local.get $q) (local.get $n))
        (f64.mul (f64.const 0.312) (f64.sqrt (local.get $s))))
      (f64.const 0.375))))
