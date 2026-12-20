--------------------------- MODULE SkillGate ---------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS Skills, Orchestrators, SupportLimit, MaxCalls

CallIDs == 1..MaxCalls

VARIABLES loaded, callState, callSkill

vars == <<loaded, callState, callSkill>>

DefaultSkill == CHOOSE s \in Skills : TRUE

Init ==
  /\ loaded = {}
  /\ callState = [c \in CallIDs |-> "idle"]
  /\ callSkill = [c \in CallIDs |-> DefaultSkill]

\* Active calls reserve their requested skill from the moment the gate starts
\* checking until the call settles in execute.after.
Active ==
  {s \in Skills :
    \E c \in CallIDs : callSkill[c] = s /\ callState[c] \in {"reserved", "admitted"}}

Planned == loaded \cup Active

ValidSet(P) ==
  /\ Cardinality(P \cap Orchestrators) <= 1
  /\ Cardinality(P \ Orchestrators) <= 1 + SupportLimit

CheckOK(s) ==
  /\ (s \notin Orchestrators \/ Cardinality(Planned \cap Orchestrators) <= 1)
  /\ Cardinality(Planned \ Orchestrators) <= 1 + SupportLimit

Start(c, s) ==
  /\ callState[c] = "idle"
  /\ callState' = [callState EXCEPT ![c] = "reserved"]
  /\ callSkill' = [callSkill EXCEPT ![c] = s]
  /\ loaded' = loaded

Admit(c) ==
  /\ callState[c] = "reserved"
  /\ IF CheckOK(callSkill[c])
     THEN callState' = [callState EXCEPT ![c] = "admitted"]
     ELSE callState' = [callState EXCEPT ![c] = "idle"]
  /\ UNCHANGED <<loaded, callSkill>>

Complete(c) ==
  /\ callState[c] = "admitted"
  /\ loaded' = loaded \cup {callSkill[c]}
  /\ callState' = [callState EXCEPT ![c] = "idle"]
  /\ UNCHANGED callSkill

Fail(c) ==
  /\ callState[c] = "admitted"
  /\ callState' = [callState EXCEPT ![c] = "idle"]
  /\ UNCHANGED <<loaded, callSkill>>

PromptSelect(T) ==
  /\ loaded' = IF ValidSet(loaded \cup Active \cup T) THEN loaded \cup T ELSE loaded
  /\ UNCHANGED <<callState, callSkill>>

Next ==
  \/ \E c \in CallIDs : \E s \in Skills : Start(c, s)
  \/ \E c \in CallIDs : Admit(c)
  \/ \E c \in CallIDs : Complete(c)
  \/ \E c \in CallIDs : Fail(c)
  \/ \E T \in SUBSET Skills : PromptSelect(T)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ loaded \subseteq Skills
  /\ callState \in [CallIDs -> {"idle", "reserved", "admitted"}]
  /\ callSkill \in [CallIDs -> Skills]

AtMostOneOrchestrator == Cardinality(loaded \cap Orchestrators) <= 1

SupportBudgetRespected ==
  Cardinality(loaded \ Orchestrators) <= 1 + SupportLimit
============================================================================
