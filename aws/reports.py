"""One scheduled report per active journal and calendar period."""
import datetime as dt
import json
import os
import time
import traceback
import uuid
from collections import Counter, defaultdict
from zoneinfo import ZoneInfo

import boto3
from botocore.exceptions import ClientError


def periods(end, period):
    if period == "week":
        start = end - dt.timedelta(days=end.weekday())
        previous = start - dt.timedelta(days=7)
    elif period == "month":
        start = end.replace(day=1)
        previous = (start - dt.timedelta(days=1)).replace(day=1)
    elif period == "year":
        start = end.replace(month=1, day=1)
        previous = start.replace(year=start.year - 1)
    else:
        raise ValueError("Unknown period")
    return previous.isoformat(), start.isoformat(), end.isoformat()


def rows(table, owner):
    args = dict(KeyConditionExpression="#o = :o", ExpressionAttributeNames={"#o": "owner"},
                ExpressionAttributeValues={":o": owner}, Limit=50, ConsistentRead=True)
    while True:
        page = table.query(**args)
        yield from (item for item in page["Items"] if not item.get("deleted") and item.get("kind") not in ("report","goal"))
        if not page.get("LastEvaluatedKey"):
            return
        args["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def sample(items, limit):
    if len(items) <= limit:
        return items
    return [items[round(i * (len(items)-1)/(limit-1))] for i in range(limit)]


def summary(items):
    totals = Counter()
    names = Counter()
    best = defaultdict(list)
    measures = defaultdict(list)
    water = Counter()
    meals = []
    supplements = defaultdict(set)
    runs = []
    for row in sorted(items, key=lambda x: (x["date"], x.get("createdAt", ""))):
        day = row["date"]
        kind = row.get("kind", "workout")
        totals[kind] += 1
        if kind == "workout":
            for exercise in row["exercises"]:
                name = exercise["name"]
                names[name] += 1
                totals["sets"] += len(exercise["sets"])
                if exercise["mode"] == "load":
                    sets = exercise["sets"]
                    totals["volumeKg"] += sum(float(s["weight"])*int(s["reps"]) for s in sets)
                    best[name].append(max(float(s["weight"]) for s in sets))
        elif kind == "run":
            runs.append([day, float(row["km"]), int(row["seconds"])])
        elif kind == "water":
            water[day] += float(row["value"])
        elif kind == "meal":
            meals.append([day, row["meal"], row["note"][:300]])
        elif kind == "supplement":
            supplements[row["name"]].add(day)
        elif kind == "weight":
            measures["weightKg"].append(float(row["value"]))
        elif kind == "measure":
            for key in ("Chest", "Waist", "Hips", "Arm", "Thigh", "Calf", "Shoulders", "Forearm"):
                if key in row:
                    measures[key+"Cm"].append(float(row[key]))
    distance = sum(r[1] for r in runs)
    seconds = sum(r[2] for r in runs)
    five_k = [r[2] for r in runs if abs(r[1]-5)<0.00001]
    return dict(counts=totals, topSetKgFirstLast={n:[best[n][0], best[n][-1]] for n, _ in names.most_common(10) if best[n]},
                firstLast={k:[v[0],v[-1],len(v)] for k,v in measures.items()},
                waterDays=len(water), meanLoggedMl=round(sum(water.values())/len(water)) if water else None,
                supplementDays={k:len(v) for k,v in list(supplements.items())[:15]},
                runKm=round(distance, 2), runSeconds=seconds, paceSecondsPerKm=round(seconds/distance) if distance else None,
                fiveKmRuns=len(five_k), fastestFiveKmSeconds=min(five_k,default=None),
                sampleRunsDateKmSeconds=sample(runs, 10), sampleMeals=sample(meals, 24))


def best_lifts(workouts):
    best = {}
    for workout in sorted(workouts,key=lambda item:item["date"]):
        for exercise in workout["exercises"]:
            if exercise["mode"] != "load":
                continue
            name = exercise["name"]
            weight = max(float(s["weight"]) for s in exercise["sets"])
            if weight > best.get(name, {}).get("kg", 0):
                best[name] = {"kg":weight,"date":workout["date"]}
    return best


def build_payload(workouts, journal, goal, period, bounds):
    previous, start, end = bounds
    logs = [r for r in workouts+journal if previous <= r["date"] <= end]
    current = [r for r in logs if r["date"] >= start]
    if not current:
        return None, {}
    before = summary([r for r in logs if r["date"] < start])
    before.pop("sampleMeals")
    now = summary(current)
    best_now = best_lifts([w for w in workouts if start <= w["date"] <= end])
    best_before = best_lifts([w for w in workouts if w["date"] < start])
    records = [{"lift":name,"result":value,"previousBest":best_before[name]}
               for name,value in best_now.items() if name in best_before and value["kg"] > best_before[name]["kg"]]
    meals = now.pop("sampleMeals")
    evidence = {
        "coverage":{"current":now["counts"],"previous":before["counts"],"sampledMeals":len(meals)},
        "training":{"current":now["topSetKgFirstLast"],"previous":before["topSetKgFirstLast"]},
    }
    for metric, fields in {"body":("firstLast",),"running":("runKm","runSeconds","paceSecondsPerKm",
                                                                "fiveKmRuns","fastestFiveKmSeconds","sampleRunsDateKmSeconds"),
                           "water":("waterDays","meanLoggedMl"),"supplements":("supplementDays",)}.items():
        evidence[metric] = {"current":{k:now[k] for k in fields},"previous":{k:before[k] for k in fields}}
    evidence["meals"] = meals
    weight = max((row for row in journal if row["kind"]=="weight" and row["date"] <= end),
                 key=lambda row:(row["date"],row["createdAt"]),default=None)
    if weight:
        evidence["body"]["latestWeight"] = {"kg":float(weight["value"]),"date":weight["date"]}
    charts = {}
    for i,record in enumerate(records[:12]):
        evidence[f"pr.{i+1}"] = record
    for kind,label,source in [("volume","Lifting volume","workout"),("run","Running distance","run"),
                               ("pace","Running pace","run"),("weight","Body weight","weight"),
                               ("water","Water intake","water"),("supplement","Supplement intake","supplement")]:
        if now["counts"][source]:
            charts[kind] = {"metric":kind,"label":label}
    for part in ("Chest","Waist","Hips","Arm","Thigh","Calf","Shoulders","Forearm"):
        if part+"Cm" in now["firstLast"]:
            charts["measure."+part.lower()] = {"metric":"measure","part":part,"label":part+" measurement"}
    for i,name in enumerate(now["topSetKgFirstLast"]):
        charts[f"lift.{i+1}"] = {"metric":"lift","lift":name,"label":name+" top set"}
    return {"period":period,"current":{"start":start,"end":end},
            "previous":{"start":previous,"end":(dt.date.fromisoformat(start)-dt.timedelta(days=1)).isoformat()},
            "bodyGoal":goal,"evidence":evidence,"availableCharts":charts}, charts


def is_fallback(report):
    return report.get("summary",{}).get("text","").startswith("AI review unavailable. Logged totals for this period")


def generate(table, model, user, period, bounds, retry_fallback=False):
    previous, start, end = bounds
    owner = "journal#" + user
    key = {"owner":owner, "id":str(uuid.uuid5(uuid.NAMESPACE_URL, owner + period + start))}
    existing = table.get_item(Key=key, ConsistentRead=True).get("Item",{})
    if retry_fallback:
        if existing.get("date") != end or not is_fallback(existing.get("report",{})):
            return "skipped"
    elif existing.get("text") or existing.get("report"):
        return "skipped"
    item = table.get_item(Key={"owner":owner,"id":"00000000-0000-4000-8000-000000000001"},
                          ConsistentRead=True).get("Item", {})
    goal = {k:float(item[k]) if k in ("heightCm","startingKg") else item[k]
            for k in ("heightCm","startingKg","gender","goal") if k in item} or None
    data, charts = build_payload(list(rows(table,user)),list(rows(table,owner)),goal,period,bounds)
    if not data:
        return "empty"
    now = int(time.time())
    lock = dict(key, kind="report", date=end, start=start, period=period, lease=now+150)
    condition = "attribute_not_exists(id) OR #expiry < :now"
    names, values = {"#expiry":"lease"}, {":now":now}
    if retry_fallback:
        # Keep the old review readable, even during a timeout or concurrent retry.
        lock = dict(existing,lease=now+150)
        condition = "#report = :old AND (attribute_not_exists(#expiry) OR #expiry < :now)"
        names["#report"] = "report"
        values[":old"] = existing["report"]
    try:
        table.put_item(Item=lock,ConditionExpression=condition,
                       ExpressionAttributeNames=names,ExpressionAttributeValues=values)
    except ClientError as error:
        if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return "skipped"
        raise
    guard = dict(ConditionExpression="#expiry = :lease",ExpressionAttributeNames={"#expiry":"lease"},
                 ExpressionAttributeValues={":lease":lock["lease"]})
    existing.pop("lease",None)
    try:
        report = request_report(model,data,charts)
        selected = {key:charts[key] for key in report["recommended_charts"]}
        saved = dict(key,kind="report",date=end,start=start,period=period,report=report,charts=selected)
        fallback = is_fallback(report)
        table.put_item(Item=existing if retry_fallback and fallback else saved,**guard)
        return "fallback" if fallback else "ai"
    except Exception:
        if retry_fallback:
            table.put_item(Item=existing,**guard)
        else:
            table.delete_item(Key=key,**guard)
        raise


def handler(event, context):
    end = dt.datetime.fromisoformat(event["scheduled"]).astimezone(ZoneInfo("Asia/Kolkata")).date()
    bounds = periods(end, event["period"])
    table = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])
    model = boto3.client("bedrock-runtime")
    pages = boto3.client("cognito-idp").get_paginator("list_users")
    failed = 0
    results = Counter()
    for page in pages.paginate(UserPoolId=os.environ["POOL_ID"]):
        for user in page["Users"]:
            if user["Enabled"] and user["UserStatus"] == "CONFIRMED":
                sub = next(a["Value"] for a in user["Attributes"] if a["Name"]=="sub")
                try:
                    result = generate(table, model, sub, event["period"], bounds,event.get("retryFallback") is True)
                    results[result] += 1
                except Exception as error:
                    print(type(error).__name__,getattr(error,"response",{}).get("Error",{}).get("Code",""),
                          [(frame.name,frame.lineno) for frame in traceback.extract_tb(error.__traceback__)])
                    failed += 1
    print("Report results",dict(results))
    if failed:
        raise RuntimeError("Some reports failed. Retry incomplete reports.")
    return dict(results)
