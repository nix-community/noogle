let
  /**Docs*/
  foo =
    let
      doRecurse = { recurseForDerivations = true; };
    in
    attrs: attrs // doRecurse;
in foo
