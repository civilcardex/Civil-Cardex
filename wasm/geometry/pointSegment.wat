;; Geometry kernels in WebAssembly, mirroring the TypeScript sources:
;;   distance         <- distToSegment / proyectarEnSegmento (lib/shared/geometry.ts)
;;   polylineDistance <- distToPolyline (batch API over linear memory: f64 x,y pairs)
;; A degenerate segment (lenSq < 1e-12) uses t = 0, exactly the TS fallback.
(module
  (memory (export "memory") 1)
  (func $dist
    (param $px f64) (param $py f64)
    (param $ax f64) (param $ay f64)
    (param $bx f64) (param $by f64)
    (result f64)
    (local $dx f64) (local $dy f64) (local $lenSq f64)
    (local $t f64) (local $x f64) (local $y f64) (local $ex f64) (local $ey f64)
    (local.set $dx (f64.sub (local.get $bx) (local.get $ax)))
    (local.set $dy (f64.sub (local.get $by) (local.get $ay)))
    (local.set $lenSq
      (f64.add
        (f64.mul (local.get $dx) (local.get $dx))
        (f64.mul (local.get $dy) (local.get $dy))))
    (if (f64.lt (local.get $lenSq) (f64.const 1e-12))
      (then (local.set $t (f64.const 0)))
      (else
        (local.set $t
          (f64.max (f64.const 0)
            (f64.min (f64.const 1)
              (f64.div
                (f64.add
                  (f64.mul (f64.sub (local.get $px) (local.get $ax)) (local.get $dx))
                  (f64.mul (f64.sub (local.get $py) (local.get $ay)) (local.get $dy)))
                (local.get $lenSq)))))))
    (local.set $x (f64.add (local.get $ax) (f64.mul (local.get $t) (local.get $dx))))
    (local.set $y (f64.add (local.get $ay) (f64.mul (local.get $t) (local.get $dy))))
    (local.set $ex (f64.sub (local.get $px) (local.get $x)))
    (local.set $ey (f64.sub (local.get $py) (local.get $y)))
    (f64.sqrt
      (f64.add
        (f64.mul (local.get $ex) (local.get $ex))
        (f64.mul (local.get $ey) (local.get $ey)))))
  (func (export "distance")
    (param $px f64) (param $py f64)
    (param $ax f64) (param $ay f64)
    (param $bx f64) (param $by f64)
    (result f64)
    (call $dist
      (local.get $px) (local.get $py)
      (local.get $ax) (local.get $ay)
      (local.get $bx) (local.get $by)))
  ;; Minimum distance from (px,py) to the polyline of n points stored at $ptr as
  ;; f64 pairs; Infinity when n < 2 (same contract as distToPolyline).
  (func (export "polylineDistance")
    (param $px f64) (param $py f64) (param $ptr i32) (param $n i32)
    (result f64)
    (local $p i32) (local $restantes i32) (local $min f64) (local $d f64)
    (local $ax f64) (local $ay f64) (local $bx f64) (local $by f64)
    (if (i32.lt_s (local.get $n) (i32.const 2))
      (then (return (f64.const inf))))
    (local.set $min (f64.const inf))
    (local.set $p (local.get $ptr))
    (local.set $restantes (i32.sub (local.get $n) (i32.const 1)))
    (loop $siguiente
      (local.set $ax (f64.load (local.get $p)))
      (local.set $ay (f64.load (i32.add (local.get $p) (i32.const 8))))
      (local.set $bx (f64.load (i32.add (local.get $p) (i32.const 16))))
      (local.set $by (f64.load (i32.add (local.get $p) (i32.const 24))))
      (local.set $d
        (call $dist
          (local.get $px) (local.get $py)
          (local.get $ax) (local.get $ay)
          (local.get $bx) (local.get $by)))
      (if (f64.lt (local.get $d) (local.get $min))
        (then (local.set $min (local.get $d))))
      (local.set $p (i32.add (local.get $p) (i32.const 16)))
      (local.set $restantes (i32.sub (local.get $restantes) (i32.const 1)))
      (br_if $siguiente (i32.gt_s (local.get $restantes) (i32.const 0))))
    (local.get $min)))
