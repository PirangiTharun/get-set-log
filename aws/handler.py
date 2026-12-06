"""API Gateway HTTP API payload v2. DynamoDB keys always come from the verified user."""
import datetime as dt
import json
import os
import uuid
from decimal import Decimal

import boto3
from botocore.exceptions import ClientError

GOAL_ID = "00000000-0000-4000-8000-000000000001"

table = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])


def reply(status, body):
    def number(n):
        if isinstance(n, Decimal):
            return int(n) if n == n.to_integral() else float(n)
        raise TypeError()
    return {"statusCode": status, "headers": {"Content-Type": "application/json", "Cache-Control": "no-store"},
            "body": json.dumps(body, default=number, allow_nan=False)}


def guid(value):
    if not isinstance(value, str) or str(uuid.UUID(value)) != value:
        raise ValueError()
    return value


def clean_text(value, limit):
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= limit:
        raise ValueError()
    return value.strip()


def bounded(value, minimum, maximum, integral=False):
    if type(value) not in (int, Decimal) or not minimum <= value <= maximum:
        raise ValueError()
    if integral and int(value) != value:
        raise ValueError()
    return value


def validate(w, workout_id):
    if not isinstance(w, dict) or w.get("id") != workout_id:
        raise ValueError()
    if w.get("deleted") is True:
        return {"id": workout_id, "deleted": True}
    date = dt.date.fromisoformat(w["date"])
    if date.isoformat() != w["date"] or not dt.date(1970, 1, 1) <= date <= dt.datetime.now(dt.timezone.utc).date() + dt.timedelta(days=1):
        raise ValueError()
    created = clean_text(w["createdAt"], 40)
    dt.datetime.fromisoformat(created)
    if not isinstance(w["exercises"], list) or not 1 <= len(w["exercises"]) <= 25:
        raise ValueError()
    exercises, names = [], set()
    for e in w["exercises"]:
        name = clean_text(e["name"], 64)
        if name.casefold() in names or not isinstance(e["sets"], list) or not 1 <= len(e["sets"]) <= 50:
            raise ValueError()
        names.add(name.casefold())
        mode = e["mode"]
        if mode not in ("load", "reps", "time") or e["type"] not in ("barbell", "plate", "dumbbell", "cable", "cardio", "body"):
            raise ValueError()
        sets = []
        for s in e["sets"]:
            if mode == "time":
                sets.append({"seconds": bounded(s["seconds"], 1, 86400, True)})
            else:
                entry = {"reps": bounded(s["reps"], 1, 1000, True)}
                if mode == "load":
                    entry["weight"] = bounded(s["weight"], 0, 2000)
                sets.append(entry)
        exercises.append({"name": name, "group": clean_text(e["group"], 32), "type": e["type"], "mode": mode, "sets": sets})
    return {"id": workout_id, "title": clean_text(w["title"], 80), "date": date.isoformat(),
            "createdAt": created, "exercises": exercises}


def journal_entry(w, key):
    if w["id"] != key or uuid.UUID(key).version != 4:
        raise ValueError()
    if w.get("deleted") is True:
        return {"id": key, "deleted": True}
    day = dt.date.fromisoformat(w["date"])
    if day.isoformat() != w["date"] or day > dt.datetime.now(dt.timezone.utc).date()+dt.timedelta(days=1):
        raise ValueError()
    kind = w["kind"]
    result = {"id": key, "date": day.isoformat(), "kind": kind}
    if (kind == "goal") != (key == GOAL_ID):
        raise ValueError()
    if kind == "goal":
        result.update(heightCm=bounded(w["heightCm"], 50, 300), startingKg=bounded(w["startingKg"], 1, 1000),
                      goal=clean_text(w["goal"], 1200))
        if w["gender"] not in ("male", "female"):
            raise ValueError()
        result["gender"] = w["gender"]
    elif kind == "run":
        result.update(km=bounded(w["km"], Decimal("0.01"), 1000), seconds=bounded(w["seconds"], 1, 604800, True))
    elif kind == "measure":
        for part in ("Chest", "Waist", "Hips", "Arm", "Thigh", "Calf", "Shoulders", "Forearm"):
            if part in w:
                result[part] = bounded(w[part], 1, 500)
        if len(result) == 3:
            raise ValueError()
    elif kind == "meal":
        result.update(meal=clean_text(w["meal"], 30), note=clean_text(w["note"], 1200))
    elif kind == "supplement":
        result.update(name=clean_text(w["name"], 80), amount=clean_text(w["amount"], 60))
    elif kind in ("water", "weight"):
        result["value"] = bounded(w["value"], 1, 10000 if kind == "water" else 1000)
    else:
        raise ValueError()
    result["createdAt"] = clean_text(w["createdAt"], 40)
    dt.datetime.fromisoformat(result["createdAt"])
    return result


def public(item):
    return {k: v for k, v in item.items() if k not in ("owner", "mutation")}


def handler(event, context):
    claims = event.get("requestContext", {}).get("authorizer", {}).get("jwt", {}).get("claims", {})
    if not claims.get("sub") or claims.get("token_use") != "access" or "openid" not in claims.get("scope", "").split():
        return reply(403, {"error": "Sign-in required"})
    owner = claims["sub"]
    route = event.get("routeKey")
    journal = route in ("GET /workouts/journal", "PUT /workouts/journal/{id}")
    if journal:
        owner = "journal#" + owner
    try:
        if route in ("GET /workouts", "GET /workouts/journal"):
            args = {"KeyConditionExpression": "#u = :u", "ExpressionAttributeNames": {"#u": "owner"},
                    "ExpressionAttributeValues": {":u": owner}, "ConsistentRead": True, "Limit": 20}
            cursor = (event.get("queryStringParameters") or {}).get("cursor")
            if cursor:
                args["ExclusiveStartKey"] = {"owner": owner, "id": guid(cursor)}
            result = table.query(**args)
            return reply(200, {"items": [public(i) for i in result["Items"] if not i.get("deleted") or i["id"] == GOAL_ID],
                               "cursor": result.get("LastEvaluatedKey", {}).get("id")})
        if route not in ("PUT /workouts/{id}", "PUT /workouts/journal/{id}"):
            return reply(404, {"error": "Unknown route"})
        raw = event.get("body") or ""
        if event.get("isBase64Encoded") or len(raw.encode("utf-8")) > 32768:
            return reply(413, {"error": "Workout too large"})
        data = json.loads(raw, parse_float=Decimal)
        workout_id = guid(event["pathParameters"]["id"])
        revision = bounded(data["revision"], 0, 2**31-1, True)
        mutation = guid(data["mutation"])
        validator = journal_entry if journal else validate
        item = {**validator(data["workout"], workout_id), "owner": owner, "revision": revision+1, "mutation": mutation}
        args = {"Item": item, "ConditionExpression": "attribute_not_exists(#id)",
                "ExpressionAttributeNames": {"#id": "id"}}
        if revision:
            args.update(ConditionExpression="#rev = :r", ExpressionAttributeNames={"#rev": "revision"},
                        ExpressionAttributeValues={":r": revision})
        try:
            table.put_item(**args)
        except ClientError as err:
            if err.response["Error"]["Code"] != "ConditionalCheckFailedException":
                raise
            existing = table.get_item(Key={"owner": owner, "id": workout_id}, ConsistentRead=True).get("Item", {})
            if existing.get("mutation") == mutation:
                return reply(200, public(existing))
            return reply(409, {"error": "Workout revision conflict"})
        return reply(200, public(item))
    except (ValueError, TypeError, KeyError, AttributeError, ArithmeticError, OverflowError):
        return reply(400, {"error": "Invalid workout or request"})
    except ClientError as err:
        if err.response["Error"]["Code"] in ("ProvisionedThroughputExceededException", "ThrottlingException", "RequestLimitExceeded"):
            return reply(429, {"error": "Capacity limit reached"})
        raise
